package service_test

import (
	"math"
	"testing"

	"absensiku/internal/service"
)

func TestBestFaceDistance(t *testing.T) {
	candidate := make([]float64, 128)
	closeTpl := make([]float64, 128)
	farTpl := make([]float64, 128)
	for i := range farTpl {
		farTpl[i] = 1.0
	}
	closeTpl[0] = 0.05

	t.Run("Positive/SelectsClosestFaceTemplate", func(t *testing.T) {
		dist, ok := service.BestFaceDistance(candidate, [][]float64{farTpl, closeTpl})
		if !ok {
			t.Fatal("expected match against valid 128-d templates")
		}
		if math.Abs(dist-0.05) > 1e-9 {
			t.Fatalf("expected distance 0.05, got %v", dist)
		}
	})

	t.Run("Negative/EmptyAndMismatchedLengthTemplates", func(t *testing.T) {
		if _, ok := service.BestFaceDistance(candidate, nil); ok {
			t.Fatal("expected ok=false when no templates exist")
		}
		if _, ok := service.BestFaceDistance(candidate, [][]float64{{1, 2, 3}}); ok {
			t.Fatal("expected ok=false when template dimension mismatches 128")
		}
	})
}

func TestVerifyFaceTemplates(t *testing.T) {
	registered := make([]float64, 128)
	matching := make([]float64, 128)
	matching[0] = 0.1
	mismatching := make([]float64, 128)
	for i := range mismatching {
		mismatching[i] = 1.0
	}

	t.Run("Positive/RegisteredFaceMatchesAndLimitIsOne", func(t *testing.T) {
		if service.MaxFacesPerUser != 1 {
			t.Fatalf("expected MaxFacesPerUser == 1, got %d", service.MaxFacesPerUser)
		}
		score, verified, err := service.VerifyFaceTemplates(matching, [][]float64{registered}, true, 0.6)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}
		if !verified || score == nil || *score > 0.6 {
			t.Fatalf("expected verified face with distance <= 0.6, got verified=%v score=%v", verified, score)
		}
	})

	t.Run("Negative/UnregisteredOrMismatchRejected", func(t *testing.T) {
		if _, _, err := service.VerifyFaceTemplates(matching, nil, false, 0.6); err == nil {
			t.Fatal("expected unregistered face to fail even when faceRequired=false")
		}
		if _, _, err := service.VerifyFaceTemplates(nil, [][]float64{registered}, true, 0.6); err == nil {
			t.Fatal("expected missing candidate descriptor to fail when faceRequired=true")
		}
		if _, _, err := service.VerifyFaceTemplates(mismatching, [][]float64{registered}, true, 0.6); err == nil {
			t.Fatal("expected mismatching face to be rejected when faceRequired=true")
		}
	})
}
