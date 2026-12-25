# Build stage
FROM golang:alpine AS builder
WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .

RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /usr/local/bin/app ./cmd/api

# Runtime stage
FROM alpine:3.21 AS runner
WORKDIR /app

RUN apk add --no-cache ca-certificates tzdata

COPY --from=builder /usr/local/bin/app /usr/local/bin/app

ENV PORT=8080
EXPOSE 8080

CMD ["app"]
