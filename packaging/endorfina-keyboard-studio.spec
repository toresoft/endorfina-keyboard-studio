%global debug_package %{nil}
%define _build_id_links none
%define __strip /bin/true
%define __brp_check_rpaths %{nil}
# Prefisso 70-: valutata prima di 73-seat-late.rules, così TAG+="uaccess" ha effetto
%global udev_rule 70-endorfina-keyboards.rules

Name:           endorfina-keyboard-studio
Version:        %{app_version}
Release:        1%{?dist}
Summary:        Software di configurazione non ufficiale per le tastiere cablate Endorfy (RGB, Keymap, Macro, Profili)
License:        MIT
ExclusiveArch:  x86_64
# Il progetto era distribuito come endorfy-keyboard-studio: questo pacchetto lo sostituisce all'aggiornamento
Obsoletes:      endorfy-keyboard-studio < %{version}-%{release}

AutoReqProv:    no
Requires:       gtk3
Requires:       nss
Requires:       libX11
Requires:       libXcomposite
Requires:       libXdamage
Requires:       libXext
Requires:       libXfixes
Requires:       libXrandr
Requires:       mesa-libgbm
Requires:       alsa-lib
Requires:       at-spi2-atk
Requires:       cups-libs
Requires:       libxkbcommon
Requires:       systemd-libs
Requires:       systemd-udev
Requires:       hicolor-icon-theme
Requires(post): systemd-udev
Requires(postun): systemd-udev

%description
endorfina Keyboard Studio è un'applicazione Electron per Linux che configura le
35 tastiere cablate Endorfy (VID 0x3299): serie Omnis K80, Thock TKL K82,
Thock K87, Thock Compact K89 e Thock 75% K90.

È un progetto indipendente e non ufficiale: non è affiliato a Endorfy né
approvato da esso. I nomi dei modelli servono solo a indicare la compatibilità.

Include il driver USB HID nativo su /dev/hidraw*, le regole udev per l'accesso
senza privilegi di root (70-endorfina-keyboards.rules), 19 modalità RGB, editor
per-tasto Custom LED, rimappatura tasti/rotella volume, editor macro binario e
modalità Demo virtuale.

%install
rm -rf %{buildroot}
mkdir -p %{buildroot}%{_libdir}/%{name}
mkdir -p %{buildroot}%{_bindir}
mkdir -p %{buildroot}%{_datadir}/applications
mkdir -p %{buildroot}%{_datadir}/icons/hicolor/scalable/apps
mkdir -p %{buildroot}%{_udevrulesdir}

# Copia il runtime Electron + resources/app già assemblati nello stage
cp -a %{stage_dir}/app/* %{buildroot}%{_libdir}/%{name}/
chmod 4755 %{buildroot}%{_libdir}/%{name}/chrome-sandbox

# Launcher in /usr/bin
install -m 0755 %{stage_dir}/%{name}.sh %{buildroot}%{_bindir}/%{name}

# Integrazione desktop e icona
install -m 0644 %{stage_dir}/%{name}.desktop %{buildroot}%{_datadir}/applications/%{name}.desktop
install -m 0644 %{stage_dir}/%{name}.svg %{buildroot}%{_datadir}/icons/hicolor/scalable/apps/%{name}.svg

# Regole udev (prefisso 70- prima di 73-seat-late.rules per applicare TAG+="uaccess")
install -m 0644 %{stage_dir}/%{udev_rule} %{buildroot}%{_udevrulesdir}/%{udev_rule}

%post
if command -v udevadm >/dev/null 2>&1; then
    udevadm control --reload-rules >/dev/null 2>&1 || :
    udevadm trigger --subsystem-match=hidraw >/dev/null 2>&1 || :
    udevadm trigger --subsystem-match=usb --attr-match=idVendor=3299 >/dev/null 2>&1 || :
fi
if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database -q %{_datadir}/applications >/dev/null 2>&1 || :
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -f -t -q %{_datadir}/icons/hicolor >/dev/null 2>&1 || :
fi

%postun
if command -v udevadm >/dev/null 2>&1; then
    udevadm control --reload-rules >/dev/null 2>&1 || :
    udevadm trigger --subsystem-match=hidraw >/dev/null 2>&1 || :
    udevadm trigger --subsystem-match=usb --attr-match=idVendor=3299 >/dev/null 2>&1 || :
fi
if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database -q %{_datadir}/applications >/dev/null 2>&1 || :
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -f -t -q %{_datadir}/icons/hicolor >/dev/null 2>&1 || :
fi

%files
%defattr(-,root,root,-)
%{_libdir}/%{name}
%{_bindir}/%{name}
%{_datadir}/applications/%{name}.desktop
%{_datadir}/icons/hicolor/scalable/apps/%{name}.svg
%{_udevrulesdir}/%{udev_rule}

%changelog
* Sat Dec 12 2026 Maintainer - 1.2.1-1
- Pacchetti DEB, AppImage e binario portabile; release automatiche con GitHub Actions
* Sat Dec 12 2026 Maintainer - 1.2.0-1
- Interfaccia in italiano, inglese e cinese semplificato; tema chiaro/scuro che segue il sistema
- La tastiera non resta più bloccata dopo la chiusura dell'app o una scrittura fallita
* Sat Dec 12 2026 Maintainer - 1.1.0-1
- Rinominato in endorfina-keyboard-studio; sostituisce il pacchetto endorfy-keyboard-studio
* Tue Dec 08 2026 Maintainer - 1.0.0-1
- Prima release RPM con installazione automatica delle regole udev
