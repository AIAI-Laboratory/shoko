package updater

import (
	"context"
	"debug/macho"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/sys/unix"
)

const bundleID = "com.wails.shoko"

type installation struct {
	bundle  string
	version string
	restart *os.File
}

func currentInstallation() *installation {
	exe, err := os.Executable()
	if err != nil {
		return nil
	}
	exe, err = filepath.EvalSymlinks(exe)
	if err != nil {
		return nil
	}
	bundle := filepath.Dir(filepath.Dir(filepath.Dir(exe)))
	if filepath.Ext(bundle) != ".app" || exe != filepath.Join(bundle, "Contents", "MacOS", "Shoko") {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	id, err := plistValue(ctx, bundle, "CFBundleIdentifier")
	if err != nil || id != bundleID {
		return nil
	}
	version, err := plistValue(ctx, bundle, "CFBundleShortVersionString")
	if err != nil || !stableVersion.MatchString(version) {
		return nil
	}
	return &installation{bundle: bundle, version: version}
}

func plistValue(ctx context.Context, bundle, key string) (string, error) {
	out, err := exec.CommandContext(ctx, "/usr/bin/plutil", "-extract", key, "raw", "-o", "-",
		filepath.Join(bundle, "Contents", "Info.plist")).Output()
	return strings.TrimSpace(string(out)), err
}

func (i *installation) stage(ctx context.Context, image, temp, version string) (string, error) {
	staging, err := os.MkdirTemp(filepath.Dir(i.bundle), ".shoko-update-")
	if err != nil {
		return "", errors.New("cannot prepare an update next to Shoko. Download the DMG from GitHub and update in Finder")
	}
	ready := false
	defer func() {
		if !ready {
			_ = os.RemoveAll(staging)
		}
	}()
	mount := filepath.Join(temp, "mount")
	if err := os.Mkdir(mount, 0o700); err != nil {
		return "", err
	}
	defer func() {
		detachCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := run(detachCtx, "/usr/bin/hdiutil", "detach", mount); err != nil {
			forceCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_ = run(forceCtx, "/usr/bin/hdiutil", "detach", "-force", mount)
		}
	}()
	if err := run(ctx, "/usr/bin/hdiutil", "attach", "-readonly", "-nobrowse", "-noautoopen", "-mountpoint", mount, image); err != nil {
		return "", err
	}

	source := filepath.Join(mount, "Shoko.app")
	if err := validateBundle(ctx, source, version); err != nil {
		return "", err
	}
	staged := filepath.Join(staging, "Shoko.app")
	if err := run(ctx, "/usr/bin/ditto", source, staged); err != nil {
		return "", err
	}
	ready = true
	return staging, nil
}

func validateBundle(ctx context.Context, bundle, version string) error {
	info, err := os.Lstat(bundle)
	if err != nil || !info.IsDir() {
		return errors.New("the installer does not contain a Shoko application bundle")
	}
	id, err := plistValue(ctx, bundle, "CFBundleIdentifier")
	if err != nil || id != bundleID {
		return errors.New("the installer does not match Shoko's bundle identifier")
	}
	release, err := plistValue(ctx, bundle, "CFBundleShortVersionString")
	if err != nil || release != version {
		return errors.New("the installer version does not match the release")
	}
	executable, err := plistValue(ctx, bundle, "CFBundleExecutable")
	if err != nil || executable != "Shoko" {
		return errors.New("the installer has an unexpected executable")
	}
	fat, err := macho.OpenFat(filepath.Join(bundle, "Contents", "MacOS", executable))
	if err != nil {
		return errors.New("the installer does not contain a Universal binary")
	}
	defer fat.Close()
	var intel, appleSilicon bool
	for _, arch := range fat.Arches {
		intel = intel || arch.Cpu == macho.CpuAmd64
		appleSilicon = appleSilicon || arch.Cpu == macho.CpuArm64
	}
	if !intel || !appleSilicon {
		return errors.New("the installer must support both Intel and Apple silicon")
	}
	minimum, err := plistValue(ctx, bundle, "LSMinimumSystemVersion")
	macOS, osErr := exec.CommandContext(ctx, "/usr/bin/sw_vers", "-productVersion").Output()
	running := strings.TrimSpace(string(macOS))
	if strings.Count(running, ".") == 1 {
		running += ".0"
	}
	if err != nil || osErr != nil || !stableVersion.MatchString(minimum) || !stableVersion.MatchString(running) ||
		newerVersion(minimum, running) {
		return errors.New("this update is not compatible with your macOS version")
	}
	return run(ctx, "/usr/bin/codesign", "--verify", "--deep", "--strict", "--all-architectures",
		"-R", `=identifier "com.wails.shoko"`, bundle)
}

func (i *installation) replaceAndRestart(staging, version string) (bool, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	staged := filepath.Join(staging, "Shoko.app")
	if err := validateBundle(ctx, staged, version); err != nil {
		return false, err
	}
	// Lock the current bundle so two running copies cannot both replace it.
	current, err := os.Open(i.bundle)
	if err != nil {
		return false, err
	}
	defer current.Close()
	if err := unix.Flock(int(current.Fd()), unix.LOCK_EX|unix.LOCK_NB); err != nil {
		return false, fmt.Errorf("another Shoko instance is installing an update: %w", err)
	}
	lockedInfo, statErr := current.Stat()
	namedInfo, namedErr := os.Stat(i.bundle)
	installed, versionErr := plistValue(ctx, i.bundle, "CFBundleShortVersionString")
	if statErr != nil || namedErr != nil || versionErr != nil || !os.SameFile(lockedInfo, namedInfo) ||
		installed != i.version || !newerVersion(version, installed) {
		return false, errors.New("the installed Shoko version changed. Reopen Shoko before updating")
	}
	read, write, err := os.Pipe()
	if err != nil {
		return false, err
	}
	defer read.Close()
	if err := unix.RenamexNp(staged, i.bundle, unix.RENAME_SWAP); err != nil {
		write.Close()
		return false, fmt.Errorf("could not replace Shoko. Update from the DMG in Finder: %w", err)
	}
	// Wait for the old process to exit before opening the new app. Keep the
	// previous bundle in the staging directory if macOS cannot open the update.
	restart := exec.Command("/bin/sh", "-c", `
		/bin/cat >/dev/null
		if /usr/bin/open -n "$1"; then
			/bin/rm -rf -- "$2"
		fi
	`, "shoko-restart", i.bundle, staging)
	restart.Stdin = read
	if err := restart.Start(); err != nil {
		write.Close()
		if rollback := unix.RenamexNp(staged, i.bundle, unix.RENAME_SWAP); rollback != nil {
			return true, fmt.Errorf("could not relaunch Shoko. The previous app is at %s: %w", staged, errors.Join(err, rollback))
		}
		return false, fmt.Errorf("could not restart Shoko: %w", err)
	}
	i.restart = write
	go func() { _ = restart.Wait() }()
	return true, nil
}

func run(ctx context.Context, command string, args ...string) error {
	out, err := exec.CommandContext(ctx, command, args...).CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s: %w: %s", filepath.Base(command), err, strings.TrimSpace(string(out)))
	}
	return nil
}
