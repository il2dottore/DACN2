package main

import (
	"fmt"
	"net"
	"net/netip"
	"net/url"
	"strconv"
)

type gatewayConfig struct {
	listen   string
	upstream *url.URL
	// labLAN is an optional second listener on one private LAN address (k3s-lab only), so lab
	// clients on that network reach the Gateway with their real source IP.
	labLAN string
}

func readGatewayConfig(getenv func(string) string) (gatewayConfig, error) {
	networkMode := getenv("DACN2_NETWORK_MODE")
	if networkMode != "" && networkMode != "compose-team" && networkMode != "k3s-lab" {
		return gatewayConfig{}, fmt.Errorf("unsupported DACN2_NETWORK_MODE")
	}
	teamMode := networkMode == "compose-team"
	k3sMode := networkMode == "k3s-lab"

	listen := getenv("DACN2_LISTEN_ADDR")
	if listen == "" {
		listen = "127.0.0.1:8443"
	}
	if !loopbackEndpoint(listen) && !(teamMode && listen == "0.0.0.0:8443") {
		return gatewayConfig{}, fmt.Errorf("listen address is not allowed in the selected network mode")
	}
	target := getenv("DACN2_UPSTREAM_URL")
	if target == "" {
		target = "http://127.0.0.1:3000"
	}
	u, err := url.Parse(target)
	if err != nil || u.Scheme != "http" || u.User != nil || u.Opaque != "" ||
		(u.Path != "" && u.Path != "/") || u.RawPath != "" || u.RawQuery != "" || u.ForceQuery ||
		u.Fragment != "" || u.RawFragment != "" ||
		(!loopbackEndpoint(u.Host) && !(teamMode && u.Host == "backend:3000") && !(k3sMode && k3sServiceEndpoint(u.Host))) {
		return gatewayConfig{}, fmt.Errorf("upstream must be an allowed HTTP origin without credentials, non-root path, query or fragment")
	}
	labLAN := getenv("DACN2_LAB_LAN_ADDR")
	if labLAN != "" && !(k3sMode && labLANEndpoint(labLAN)) {
		return gatewayConfig{}, fmt.Errorf("lab LAN address must be one private IPv4 address:port in k3s-lab mode")
	}
	return gatewayConfig{listen: listen, upstream: u, labLAN: labLAN}, nil
}

// labLANEndpoint accepts one concrete private IPv4 address with a port: never a wildcard,
// loopback, link-local or public address.
func labLANEndpoint(value string) bool {
	host, port, err := net.SplitHostPort(value)
	if err != nil {
		return false
	}
	address, err := netip.ParseAddr(host)
	if err != nil || !address.Is4() || !address.IsPrivate() {
		return false
	}
	n, err := strconv.Atoi(port)
	return err == nil && n > 0 && n <= 65535
}

func loopbackEndpoint(value string) bool {
	host, port, err := net.SplitHostPort(value)
	if err != nil {
		return false
	}
	address, err := netip.ParseAddr(host)
	if err != nil || address.Zone() != "" || !address.IsLoopback() {
		return false
	}
	n, err := strconv.Atoi(port)
	return err == nil && n > 0 && n <= 65535
}

// k3sServiceEndpoint accepts only an explicit IP:port in the default K3s service CIDR.
func k3sServiceEndpoint(value string) bool {
	host, port, err := net.SplitHostPort(value)
	if err != nil {
		return false
	}
	address, err := netip.ParseAddr(host)
	if err != nil || address.Zone() != "" || !netip.MustParsePrefix("10.43.0.0/16").Contains(address) {
		return false
	}
	n, err := strconv.Atoi(port)
	return err == nil && n > 0 && n <= 65535
}
