.PHONY: test test-api test-client build build-api build-client check

test: test-api test-client

test-api:
	cd apps/api && go test -v ./... && go vet ./...

test-client:
	cd apps/client && bun test && npx tsc --noEmit

build-api:
	cd apps/api && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o ../../server ./cmd/server

build-client:
	cd apps/client && npx expo export -p web --output-dir ../../dist

build: build-api build-client

check: test build
