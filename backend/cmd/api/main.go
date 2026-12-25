package main

import (
	"fmt"
	"os"

	"absensiku/internal/cli"
)

func main() {
	cfg, ctx, stop := cli.Init()
	defer stop()

	cmd := "serve"
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}

	var err error
	switch cmd {
	case "serve":
		err = cli.RunServe(ctx, cfg)
	case "migrate":
		err = cli.RunMigrate(ctx, cfg)
	case "seed":
		err = cli.RunSeed(ctx, cfg)
	default:
		err = fmt.Errorf("perintah tidak dikenal: %s (serve | migrate | seed)", cmd)
	}
	if err != nil {
		fmt.Fprintf(os.Stderr, "❌ gagal: %v\n", err)
		os.Exit(1)
	}
}
