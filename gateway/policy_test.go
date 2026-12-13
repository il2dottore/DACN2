package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

func policyClock() (*time.Time, func() time.Time) {
	now := time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)
	return &now, func() time.Time { return now }
}

func TestPolicyBlocksOnlyListedClientsAndExpires(t *testing.T) {
	now, clock := policyClock()
	p := newMitigationPolicy(clock)
	if err := p.replace([]policyRule{{IP: "10.0.0.9", Action: "block", TTLSeconds: 60}}); err != nil {
		t.Fatal(err)
	}
	bot, human := "10.0.0.9", "10.0.0.1"
	if got := p.decide(&bot); got != "policy_blocked" {
		t.Fatalf("bot decision %q", got)
	}
	if got := p.decide(&human); got != "" {
		t.Fatalf("human must be admitted, got %q", got)
	}
	if got := p.decide(nil); got != "" {
		t.Fatalf("unknown client must be admitted, got %q", got)
	}
	*now = now.Add(61 * time.Second)
	if got := p.decide(&bot); got != "" {
		t.Fatalf("rule must expire after TTL, got %q", got)
	}
	c := p.counters()
	if c.Total != 4 || c.Admitted != 3 || c.Blocked != 1 || c.Limited != 0 {
		t.Fatalf("counters %+v", c)
	}
}

func TestPolicyLimitIsATokenBucketAndRefreshKeepsState(t *testing.T) {
	now, clock := policyClock()
	p := newMitigationPolicy(clock)
	rule := []policyRule{{IP: "::ffff:10.0.0.5", Action: "limit", TTLSeconds: 30, RatePerSec: 2}}
	if err := p.replace(rule); err != nil {
		t.Fatal(err)
	}
	ip := "10.0.0.5"
	got := []string{p.decide(&ip), p.decide(&ip), p.decide(&ip)}
	if got[0] != "" || got[1] != "" || got[2] != "policy_limited" {
		t.Fatalf("burst of 2 then limit, got %v", got)
	}
	_ = p.replace(rule) // controller refresh must not grant a new burst
	if d := p.decide(&ip); d != "policy_limited" {
		t.Fatalf("refresh granted tokens: %q", d)
	}
	*now = now.Add(500 * time.Millisecond)
	if d := p.decide(&ip); d != "" {
		t.Fatalf("one token after 0.5 s at 2/s, got %q", d)
	}
}

func TestPolicyRejectsInvalidRulesAtomically(t *testing.T) {
	_, clock := policyClock()
	p := newMitigationPolicy(clock)
	_ = p.replace([]policyRule{{IP: "10.0.0.9", Action: "block", TTLSeconds: 60}})
	for _, bad := range []policyRule{
		{IP: "not-an-ip", Action: "block", TTLSeconds: 10},
		{IP: "10.0.0.1", Action: "drop-all", TTLSeconds: 10},
		{IP: "10.0.0.1", Action: "block", TTLSeconds: 601},
		{IP: "10.0.0.1", Action: "limit", TTLSeconds: 10, RatePerSec: 0.01},
	} {
		if err := p.replace([]policyRule{{IP: "10.0.0.2", Action: "block", TTLSeconds: 5}, bad}); err == nil {
			t.Fatalf("accepted %+v", bad)
		}
	}
	if rules := p.snapshot(); len(rules) != 1 || rules[0].IP != "10.0.0.9" {
		t.Fatalf("invalid update must not change active rules: %+v", rules)
	}
}

func TestPolicyAdminRequiresTokenAndSupportsRollback(t *testing.T) {
	_, clock := policyClock()
	p := newMitigationPolicy(clock)
	token := strings.Repeat("t", 40)
	h := p.adminHandler(token)
	call := func(method, auth, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "/policy", strings.NewReader(body))
		if auth != "" {
			r.Header.Set("Authorization", "Bearer "+auth)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := call(http.MethodPut, "", `{"rules":[]}`); w.Code != http.StatusUnauthorized {
		t.Fatalf("missing token: %d", w.Code)
	}
	if w := call(http.MethodPut, strings.Repeat("x", 40), `{"rules":[]}`); w.Code != http.StatusUnauthorized {
		t.Fatalf("wrong token: %d", w.Code)
	}
	if w := call(http.MethodPut, token, `{"rules":[{"ip":"10.0.0.9","action":"block","ttl_seconds":30}]}`); w.Code != 200 ||
		!strings.Contains(w.Body.String(), `"10.0.0.9"`) {
		t.Fatalf("install: %d %s", w.Code, w.Body.String())
	}
	if w := call(http.MethodPut, token, `{"rules":[],"extra":1}`); w.Code != http.StatusBadRequest {
		t.Fatalf("unknown fields must be refused: %d", w.Code)
	}
	if w := call(http.MethodDelete, token, ""); w.Code != 200 || len(p.snapshot()) != 0 {
		t.Fatalf("rollback: %d %v", w.Code, p.snapshot())
	}
}

func TestPolicyConfigRequiresLongTokenAndLoopbackAddress(t *testing.T) {
	env := func(values map[string]string) func(string) string { return func(k string) string { return values[k] } }
	if token, _, err := readPolicyConfig(env(nil)); err != nil || token != "" {
		t.Fatal("policy must be off without a token")
	}
	if _, _, err := readPolicyConfig(env(map[string]string{"DACN2_POLICY_TOKEN": "short"})); err == nil {
		t.Fatal("short token accepted")
	}
	long := strings.Repeat("a", 32)
	if _, _, err := readPolicyConfig(env(map[string]string{"DACN2_POLICY_TOKEN": long, "DACN2_POLICY_ADDR": "0.0.0.0:18446"})); err == nil {
		t.Fatal("non-loopback admin address accepted")
	}
	if _, addr, err := readPolicyConfig(env(map[string]string{"DACN2_POLICY_TOKEN": long})); err != nil || addr != "127.0.0.1:18446" {
		t.Fatalf("default admin address %q %v", addr, err)
	}
}

func TestK3sModeAcceptsOnlyServiceCIDRUpstream(t *testing.T) {
	env := func(values map[string]string) func(string) string { return func(k string) string { return values[k] } }
	ok := map[string]string{"DACN2_NETWORK_MODE": "k3s-lab", "DACN2_UPSTREAM_URL": "http://10.43.210.181:3000"}
	if _, err := readGatewayConfig(env(ok)); err != nil {
		t.Fatal(err)
	}
	for _, upstream := range []string{"http://192.168.145.10:3000", "http://10.42.0.5:3000", "http://example.com:3000"} {
		bad := map[string]string{"DACN2_NETWORK_MODE": "k3s-lab", "DACN2_UPSTREAM_URL": upstream}
		if _, err := readGatewayConfig(env(bad)); err == nil {
			t.Fatalf("accepted %s", upstream)
		}
	}
	if _, err := readGatewayConfig(env(map[string]string{"DACN2_UPSTREAM_URL": "http://10.43.210.181:3000"})); err == nil {
		t.Fatal("service CIDR must require k3s-lab mode")
	}
}

func TestPolicyRefusalIsObservedAndNeverProxied(t *testing.T) {
	_, clock := policyClock()
	var events []gatewayRequestEvent
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatal("blocked request reached upstream")
	}))
	defer upstream.Close()
	g, err := newGatewayTelemetry(mustURL(t, upstream.URL), http.DefaultTransport, func(e gatewayRequestEvent) { events = append(events, e) })
	if err != nil {
		t.Fatal(err)
	}
	g.policy = newMitigationPolicy(clock)
	_ = g.policy.replace([]policyRule{{IP: "10.0.0.9", Action: "block", TTLSeconds: 60}})
	r := httptest.NewRequest(http.MethodGet, "/courses", nil)
	r.RemoteAddr = "10.0.0.9:5555"
	w := httptest.NewRecorder()
	g.ServeHTTP(w, r)
	if w.Code != http.StatusTooManyRequests || len(events) != 1 || events[0].Outcome != "policy_blocked" {
		t.Fatalf("code %d events %+v", w.Code, events)
	}
}

func TestFallbackLimitsOnlyFloodingClientsWhileControllerIsSilent(t *testing.T) {
	now, clock := policyClock()
	p := newMitigationPolicy(clock)
	count := func(ip string, n int) (refused int) {
		for range n {
			if p.decide(&ip) != "" {
				refused++
			}
		}
		return refused
	}
	if got := count("10.0.0.9", 100); got != 60 {
		t.Fatalf("flood must be cut to the %v burst, refused %d", fallbackBurst, got)
	}
	if got := count("10.0.0.1", 20); got != 0 {
		t.Fatalf("ordinary client refused %d times", got)
	}
	if err := p.replace([]policyRule{}); err != nil {
		t.Fatal(err)
	}
	if got := count("10.0.0.9", 100); got != 0 {
		t.Fatalf("a live controller with no rules must admit everything, refused %d", got)
	}
	*now = now.Add(staleAfter + time.Second)
	if got := count("10.0.0.9", 100); got != 60 {
		t.Fatalf("fallback must return when the controller goes silent, refused %d", got)
	}
	if c := p.counters(); c.Fallback != 120 || c.Total != c.Admitted+c.Limited+c.Blocked+c.Fallback {
		t.Fatalf("counters do not reconcile: %+v", c)
	}
}

func TestAuditReportsOnlyRuleChanges(t *testing.T) {
	_, clock := policyClock()
	p := newMitigationPolicy(clock)
	changes := 0
	p.audit = func([]policyRule) { changes++ }
	limit := []policyRule{{IP: "10.0.0.9", Action: "limit", TTLSeconds: 30}}
	for _, rules := range [][]policyRule{{}, limit, limit, {{IP: "10.0.0.9", Action: "block", TTLSeconds: 60}}, {}, {}} {
		if err := p.replace(rules); err != nil {
			t.Fatal(err)
		}
	}
	if changes != 3 {
		t.Fatalf("want limit, block and removal audited, got %d", changes)
	}
}

func mustURL(t *testing.T, raw string) *url.URL {
	t.Helper()
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	return u
}
