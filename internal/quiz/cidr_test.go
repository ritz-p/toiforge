package quiz

import "testing"

func TestCIDRRange(t *testing.T) {
	for _, tc := range []struct {
		src, first, last, mask string
		count, offset          uint64
	}{
		{"255.255.255.255/0", "0.0.0.0", "255.255.255.255", "0.0.0.0", 1 << 32, 1<<32 - 1},
		{"203.0.113.99/26", "203.0.113.64", "203.0.113.127", "255.255.255.192", 64, 35},
		{"203.0.113.255/31", "203.0.113.254", "203.0.113.255", "255.255.255.254", 2, 1},
		{"203.0.113.1/32", "203.0.113.1", "203.0.113.1", "255.255.255.255", 1, 0},
	} {
		d := ParseCIDRDiagram(tc.src)
		if d == nil || d.First != tc.first || d.Last != tc.last || d.Mask != tc.mask || d.Count != tc.count || d.Offset != tc.offset {
			t.Errorf("%s: %+v", tc.src, d)
		}
	}
}
func TestCIDRPartsAndRoutes(t *testing.T) {
	d := ParseCIDRDiagram("198.51.100.0/24\nsplit /27")
	if d == nil || len(d.Parts) != 8 || d.Parts[7] != (Subnet{"111", "198.51.100.224", "198.51.100.255", 27}) {
		t.Fatal(d)
	}
	d = ParseCIDRDiagram("match 203.0.113.65\n203.0.113.64/26\n0.0.0.0/0\n203.0.113.128/28")
	if d == nil || d.Address != "203.0.113.65" || d.Bits != 26 || len(d.Routes) != 3 || !d.Routes[1].Matches || d.Routes[2].Matches {
		t.Fatal(d)
	}
	for _, s := range []string{"", "256.1.2.3/4", "::/0", "0.0.0.0/0\nsplit /32", "0.0.0.0/32\nsplit /33", "0.0.0.0/1\nsplit /1", "203.0.113.0/24\nunknown", "match ::1\n::/0", "match 203.0.113.1\n::/0", "match 203.0.113.1\n203.0.113.9/24", "match 203.0.113.1\n203.0.113.128/25"} {
		if ParseCIDRDiagram(s) != nil {
			t.Errorf("accepted %q", s)
		}
	}
}
