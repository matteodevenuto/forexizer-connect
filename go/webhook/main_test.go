package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func sign(body []byte, secret string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	return hex.EncodeToString(mac.Sum(nil))
}

func TestVerify(t *testing.T) {
	body := []byte(`{"id":"evt_1","type":"trade.closed"}`)
	good := sign(body, "whsec_test")
	if !Verify(body, good, "whsec_test") {
		t.Fatal("expected valid signature to verify")
	}
	if Verify(body, good+"zzzz", "whsec_test") {
		t.Fatal("expected trailing garbage to fail")
	}
	if Verify(body, strings.Repeat("é", 64), "whsec_test") {
		t.Fatal("expected non-hex utf8 to fail")
	}
	if Verify(body, sign(body, ""), "") {
		t.Fatal("expected empty secret to fail")
	}
}

func TestHandlerDedupAndReplay(t *testing.T) {
	secret := "whsec_test"
	var got []string
	h := newHandler(secret, func(e webhookEvent) { got = append(got, e.ID) })

	post := func(body string, sig string) int {
		req := httptest.NewRequest(http.MethodPost, "/", bytes.NewBufferString(body))
		if sig != "" {
			req.Header.Set("Connect-Signature", sig)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}

	ev := `{"id":"evt_1","type":"trade.closed","account":{"id":"acc_1","reference":"u1"},"data":{"symbol":"EURUSD","profit":10}}`
	if code := post(ev, "bad"); code != 401 {
		t.Fatalf("want 401, got %d", code)
	}
	if code := post("{bad", sign([]byte("{bad"), secret)); code != 400 {
		t.Fatalf("want 400, got %d", code)
	}
	sig := sign([]byte(ev), secret)
	if code := post(ev, sig); code != 200 {
		t.Fatalf("want 200, got %d", code)
	}
	if code := post(ev, sig); code != 200 {
		t.Fatalf("want 200 on dup, got %d", code)
	}
	if len(got) != 1 {
		t.Fatalf("want 1 delivery after dup, got %d", len(got))
	}
	replay := `{"id":"evt_1","replay":true,"type":"trade.closed","account":{"id":"acc_1","reference":"u1"},"data":{"symbol":"EURUSD","profit":10}}`
	if code := post(replay, sign([]byte(replay), secret)); code != 200 {
		t.Fatalf("want 200 on replay, got %d", code)
	}
	if len(got) != 2 {
		t.Fatalf("want replay to re-run, got %d", len(got))
	}
}
