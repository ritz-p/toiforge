package quiz

import (
	"encoding/binary"
	"fmt"
	"net/netip"
	"strconv"
	"strings"
)

// CIDRDiagram describes an inclusive IPv4 range, not assignable host counts.
// uint64 keeps /0 exact even on js/wasm, where int is 32 bits.
type CIDRDiagram struct {
	Address string   `json:"address"`
	Bits    int      `json:"bits"`
	Mask    string   `json:"mask"`
	First   string   `json:"first"`
	Last    string   `json:"last"`
	Count   uint64   `json:"count"`
	Offset  uint64   `json:"offset"`
	Parts   []Subnet `json:"parts,omitempty"`
	Routes  []Route  `json:"routes,omitempty"`
}

type Subnet struct {
	Label string `json:"label"`
	First string `json:"first"`
	Last  string `json:"last"`
	Bits  int    `json:"bits"`
}
type Route struct {
	Prefix  string `json:"prefix"`
	Matches bool   `json:"matches"`
}

func ipv4Number(a netip.Addr) uint64 {
	octets := a.As4()
	return uint64(binary.BigEndian.Uint32(octets[:]))
}

func dotted(n uint64) string {
	var octets [4]byte
	binary.BigEndian.PutUint32(octets[:], uint32(n))
	return netip.AddrFrom4(octets).String()
}

// ParseCIDRDiagram accepts an address/prefix, optionally followed by a
// split length, or a destination and a list of candidate routes.
func ParseCIDRDiagram(source string) *CIDRDiagram {
	lines := strings.Split(strings.TrimSpace(source), "\n")
	for i := range lines {
		lines[i] = strings.TrimSpace(lines[i])
	}
	var routes []Route
	p, err := netip.ParsePrefix(lines[0])
	if dest, ok := strings.CutPrefix(lines[0], "match "); ok {
		addr, err := netip.ParseAddr(dest)
		if err != nil || !addr.Is4() {
			return nil
		}
		best := -1
		for _, line := range lines[1:] {
			candidate, err := netip.ParsePrefix(line)
			if err != nil || !candidate.Addr().Is4() || candidate != candidate.Masked() {
				return nil
			}
			matches := candidate.Contains(addr)
			routes = append(routes, Route{candidate.String(), matches})
			if matches && candidate.Bits() > best {
				best = candidate.Bits()
			}
		}
		if best < 0 {
			return nil
		}
		p = netip.PrefixFrom(addr, best)
	} else if err != nil || !p.Addr().Is4() || len(lines) > 2 {
		return nil
	}
	first := ipv4Number(p.Masked().Addr())
	count := uint64(1) << (32 - p.Bits())
	d := &CIDRDiagram{
		Address: p.Addr().String(), Bits: p.Bits(),
		Mask:  dotted((uint64(1) << 32) - count),
		First: dotted(first), Last: dotted(first + count - 1),
		Count: count, Offset: ipv4Number(p.Addr()) - first, Routes: routes,
	}
	if len(routes) == 0 && len(lines) == 2 {
		suffix, ok := strings.CutPrefix(lines[1], "split /")
		bits, err := strconv.Atoi(suffix)
		// Bound the number of rows before any shifts or allocations.
		if !ok || err != nil || strconv.Itoa(bits) != suffix || bits <= p.Bits() || bits > 32 || bits > p.Bits()+4 {
			return nil
		}
		extra := bits - p.Bits()
		size := count >> extra
		for i := 0; i < 1<<extra; i++ {
			start := first + uint64(i)*size
			d.Parts = append(d.Parts, Subnet{fmt.Sprintf("%0*b", extra, i), dotted(start), dotted(start + size - 1), bits})
		}
	}
	return d
}
