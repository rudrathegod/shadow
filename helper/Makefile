HELPER   = com.shadow.overlay.privileged
INSTALLER = installer
ARCHS    = -arch x86_64 -arch arm64
MIN_OS   = -mmacosx-version-min=12.0

all: $(HELPER) $(INSTALLER)

$(HELPER): shadow-privileged-helper.c $(HELPER)-Info.plist
	clang $(ARCHS) $(MIN_OS) \
		-sectcreate __TEXT __info_plist $(HELPER)-Info.plist \
		shadow-privileged-helper.c -o $(HELPER)

$(INSTALLER): installer.m installer-Info.plist
	clang $(ARCHS) $(MIN_OS) \
		-sectcreate __TEXT __info_plist installer-Info.plist \
		-framework Foundation -framework ServiceManagement -framework Security \
		installer.m -o $(INSTALLER)

# --- signing ---
# Production: replace "Developer ID Application: Your Name (TEAMID)" with your cert.
IDENTITY ?= -

sign: $(HELPER) $(INSTALLER)
	codesign --force --sign "$(IDENTITY)" \
		--entitlements entitlements-helper.plist $(HELPER)
	codesign --force --sign "$(IDENTITY)" \
		--entitlements entitlements-installer.plist $(INSTALLER)

sign-dev:
	$(MAKE) sign IDENTITY=-

clean:
	rm -f $(HELPER) $(INSTALLER)

.PHONY: all sign sign-dev clean
