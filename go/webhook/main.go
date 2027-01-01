// Receive Forexizer Connect webhooks and verify their signature.
// Go 1.21+, standard library only.
//
//	CONNECT_WEBHOOK_SECRET=... go run ./webhook
package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"sync"
)

const maxBodyBytes = 1_000_000

type webhookEvent struct {
	ID      string `json:"id"`
	Type    string `json:"type"`
	Replay  bool   `json:"replay"`
	Account struct {
		ID        string `json:"id"`
		Reference string `json:"reference"`
	} `json:"account"`
	Data struct {
		Symbol     string  `json:"symbol"`
		Profit     float64 `json:"profit"`
		Commission float64 `json:"commission"`
		Swap       float64 `json:"swap"`
	} `json:"data"`
}

// Verify checks the Connect-Signature header against the raw request body in constant time.
func Verify(rawBody []byte, signature, secret string) bool {
	if secret == "" || len(signature) != 64 {
		return false
	}
	given, err := hex.DecodeString(signature)
	if err != nil || len(given) != sha256.Size {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(rawBody)
	return hmac.Equal(given, mac.Sum(nil))
}

func newHandler(secret string, onEvent func(webhookEvent)) http.Handler {
	var mu sync.Mutex
	seen := map[string]struct{}{} // use your database in production: events can arrive more than once
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
		raw, err := io.ReadAll(r.Body)
		if err != nil {
			w.WriteHeader(http.StatusRequestEntityTooLarge)
			return
		}
		if !Verify(raw, r.Header.Get("Connect-Signature"), secret) {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var event webhookEvent
		if err := json.Unmarshal(raw, &event); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusOK) // answer within 10 seconds, then do the work
		mu.Lock()
		_, dup := seen[event.ID]
		if !dup || event.Replay {
			seen[event.ID] = struct{}{}
		}
		mu.Unlock()
		if dup && !event.Replay {
			return
		}
		onEvent(event)
	})
}

func main() {
	secret := os.Getenv("CONNECT_WEBHOOK_SECRET")
	if secret == "" {
		log.Fatal("Set CONNECT_WEBHOOK_SECRET.")
	}
	handler := newHandler(secret, func(event webhookEvent) {
		if event.Type == "trade.closed" {
			net := event.Data.Profit + event.Data.Commission + event.Data.Swap
			fmt.Printf("%s %s %.2f\n", event.Account.Reference, event.Data.Symbol, net)
		} else {
			fmt.Println(event.Type, event.Account.ID)
		}
	})
	log.Println("listening on :3000")
	log.Fatal(http.ListenAndServe(":3000", handler))
}
