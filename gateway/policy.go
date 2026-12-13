package main

import (
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"sync"
	"sync/atomic"
	"time"
)

// Per-client firewall. The window classifier never blocks traffic by itself: an
// authenticated controller installs explicit per-IP rules with a TTL, and every
// rule can be rolled back at once. When the controller goes silent its rules run
// out and a generous per-IP token bucket takes over, so nobody is blocked by a
// stale decision and no single client can flood the backend.
const (
	maxPolicyRules   = 1024
	maxPolicyTTL     = 600 * time.Second
	maxPolicyBody    = 256 << 10
	defaultLimitRate = 2.0
	minPolicyToken   = 32
	staleAfter       = 15 * time.Second
	fallbackRate     = 20.0
	fallbackBurst    = 40.0
	maxFallbackIPs   = 4096
)

type policyRule struct {
	IP         string  `json:"ip"`
	Action     string  `json:"action"` // "limit" or "block"
	TTLSeconds int     `json:"ttl_seconds"`
	RatePerSec float64 `json:"rate_per_second,omitempty"`
	Reason     string  `json:"reason,omitempty"`
}

type activeRule struct {
	policyRule
	expires time.Time
	bucket  bucket
}

type bucket struct {
	tokens float64
	last   time.Time
}

// take refills the bucket and spends one token when available.
func (b *bucket) take(now time.Time, rate, burst float64) bool {
	b.tokens = min(burst, b.tokens+now.Sub(b.last).Seconds()*rate)
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

type policyCounters struct {
	Total    uint64 `json:"total"`
	Admitted uint64 `json:"admitted"`
	Limited  uint64 `json:"limited"`
	Blocked  uint64 `json:"blocked"`
	Fallback uint64 `json:"fallback_limited"`
}

type mitigationPolicy struct {
	mu      sync.Mutex
	rules   map[netip.Addr]*activeRule
	buckets map[netip.Addr]*bucket // fallback only; emptied by the next controller update
	updated time.Time
	now     func() time.Time
	audit   func(rules []policyRule)

	total, admitted, limited, blocked, fallback atomic.Uint64
}

func newMitigationPolicy(now func() time.Time) *mitigationPolicy {
	return &mitigationPolicy{rules: map[netip.Addr]*activeRule{}, buckets: map[netip.Addr]*bucket{}, now: now}
}

// decide returns "" to admit, or "policy_limited", "policy_blocked" or "fallback_limited".
func (p *mitigationPolicy) decide(ip *string) string {
	p.total.Add(1)
	decision := ""
	if ip != nil {
		if addr, err := netip.ParseAddr(*ip); err == nil {
			decision = p.evaluate(addr.Unmap())
		}
	}
	switch decision {
	case "policy_blocked":
		p.blocked.Add(1)
	case "policy_limited":
		p.limited.Add(1)
	case "fallback_limited":
		p.fallback.Add(1)
	default:
		p.admitted.Add(1)
	}
	return decision
}

func (p *mitigationPolicy) evaluate(addr netip.Addr) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := p.now()
	rule := p.rules[addr]
	if rule != nil && !now.Before(rule.expires) {
		delete(p.rules, addr)
		rule = nil
	}
	if rule != nil {
		if rule.Action == "block" {
			return "policy_blocked"
		}
		if !rule.bucket.take(now, rule.RatePerSec, max(1, rule.RatePerSec)) {
			return "policy_limited"
		}
		return ""
	}
	if !p.stale(now) {
		return ""
	}
	b := p.buckets[addr]
	if b == nil {
		if len(p.buckets) >= maxFallbackIPs {
			return "" // bounded memory: fail open instead of refusing unknown clients
		}
		b = &bucket{fallbackBurst, now}
		p.buckets[addr] = b
	}
	if !b.take(now, fallbackRate, fallbackBurst) {
		return "fallback_limited"
	}
	return ""
}

// stale reports whether the controller has been silent too long. Callers hold mu.
func (p *mitigationPolicy) stale(now time.Time) bool { return now.Sub(p.updated) > staleAfter }

func (p *mitigationPolicy) counters() policyCounters {
	return policyCounters{p.total.Load(), p.admitted.Load(), p.limited.Load(), p.blocked.Load(), p.fallback.Load()}
}

func validateRules(rules []policyRule) (map[netip.Addr]policyRule, error) {
	if len(rules) > maxPolicyRules {
		return nil, fmt.Errorf("too many rules")
	}
	out := make(map[netip.Addr]policyRule, len(rules))
	for _, rule := range rules {
		addr, err := netip.ParseAddr(rule.IP)
		if err != nil || addr.Zone() != "" {
			return nil, fmt.Errorf("invalid ip")
		}
		if rule.Action != "limit" && rule.Action != "block" {
			return nil, fmt.Errorf("action must be limit or block")
		}
		if rule.TTLSeconds < 1 || time.Duration(rule.TTLSeconds)*time.Second > maxPolicyTTL {
			return nil, fmt.Errorf("ttl_seconds must be 1..600")
		}
		if rule.Action == "limit" {
			if rule.RatePerSec == 0 {
				rule.RatePerSec = defaultLimitRate
			}
			if rule.RatePerSec < 0.1 || rule.RatePerSec > 1000 {
				return nil, fmt.Errorf("rate_per_second must be 0.1..1000")
			}
		} else {
			rule.RatePerSec = 0
		}
		if len(rule.Reason) > 200 {
			return nil, fmt.Errorf("reason too long")
		}
		rule.IP = addr.Unmap().String()
		out[addr.Unmap()] = rule
	}
	return out, nil
}

// replace installs exactly these rules (an empty list is the rollback).
func (p *mitigationPolicy) replace(rules []policyRule) error {
	valid, err := validateRules(rules)
	if err != nil {
		return err
	}
	now := p.now()
	next, changed := make(map[netip.Addr]*activeRule, len(valid)), false
	p.mu.Lock()
	for addr, rule := range valid {
		active := &activeRule{policyRule: rule, expires: now.Add(time.Duration(rule.TTLSeconds) * time.Second),
			bucket: bucket{max(1, rule.RatePerSec), now}}
		// Keep the bucket state of an unchanged limit so refreshes do not grant a new burst.
		if old := p.rules[addr]; old != nil && old.Action == rule.Action && old.RatePerSec == rule.RatePerSec {
			active.bucket = old.bucket
		}
		if old := p.rules[addr]; old == nil || old.Action != rule.Action {
			changed = true
		}
		next[addr] = active
	}
	changed = changed || len(next) != len(p.rules)
	p.rules, p.updated = next, now
	clear(p.buckets)
	p.mu.Unlock()
	if changed && p.audit != nil {
		p.audit(p.snapshot())
	}
	return nil
}

func (p *mitigationPolicy) snapshot() []policyRule {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := p.now()
	out := make([]policyRule, 0, len(p.rules))
	for addr, rule := range p.rules {
		if !now.Before(rule.expires) {
			delete(p.rules, addr)
			continue
		}
		r := rule.policyRule
		r.TTLSeconds = int(rule.expires.Sub(now).Seconds() + .999)
		out = append(out, r)
	}
	return out
}

// adminHandler serves the loopback-only control API, authenticated with a bearer token.
func (p *mitigationPolicy) adminHandler(token string) http.Handler {
	expected := []byte("Bearer " + token)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), expected) != 1 {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = io.WriteString(w, `{"error":"unauthorized"}`)
			return
		}
		if r.URL.Path != "/policy" {
			w.WriteHeader(http.StatusNotFound)
			_, _ = io.WriteString(w, `{"error":"not found"}`)
			return
		}
		switch r.Method {
		case http.MethodGet:
		case http.MethodPut:
			var body struct {
				Rules []policyRule `json:"rules"`
			}
			decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxPolicyBody))
			decoder.DisallowUnknownFields()
			if err := decoder.Decode(&body); err != nil || body.Rules == nil {
				w.WriteHeader(http.StatusBadRequest)
				_, _ = io.WriteString(w, `{"error":"expected {\"rules\":[...]}"}`)
				return
			}
			if err := p.replace(body.Rules); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
				return
			}
		case http.MethodDelete:
			_ = p.replace([]policyRule{})
		default:
			w.Header().Set("Allow", "GET, PUT, DELETE")
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		p.mu.Lock()
		stale := p.stale(p.now())
		p.mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]any{"rules": p.snapshot(), "counters": p.counters(), "fallback_active": stale})
	})
}

func readPolicyConfig(getenv func(string) string) (token, addr string, err error) {
	token = getenv("DACN2_POLICY_TOKEN")
	if token == "" {
		return "", "", nil
	}
	if len(token) < minPolicyToken {
		return "", "", fmt.Errorf("DACN2_POLICY_TOKEN must have at least 32 characters")
	}
	addr = getenv("DACN2_POLICY_ADDR")
	if addr == "" {
		addr = "127.0.0.1:18446"
	}
	if !loopbackEndpoint(addr) {
		return "", "", fmt.Errorf("DACN2_POLICY_ADDR must be a loopback endpoint")
	}
	return token, addr, nil
}
