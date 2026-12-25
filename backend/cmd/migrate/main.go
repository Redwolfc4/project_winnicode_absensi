package main

import (
	"fmt"
	"os"

	"absensiku/internal/cli"
)

func main() {
	cfg, ctx, stop := cli.Init()
	defer stop()

	if err := cli.RunMigrate(ctx, cfg); err != nil {
		fmt.Fprintf(os.Stderr, "❌ gagal: %v\n", err)
		os.Exit(1)
	}
}
