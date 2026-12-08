# Wdrożenie MyAdBlue Asystent (APK)

Ta wersja (**1.1.2**) zastępuje starą instalację na telefonie — ten sam pakiet `com.piotrsz.adblueapka`, więc Android zaktualizuje aplikację (dane lokalne zostają).

> **Uwaga (Expo 58 + mapy):** release APK potrafił się zamykać zaraz po splashu (WorkManager/R8). Od 1.1.2 minify R8 jest wyłączone, a initializer WorkManager usunięty z Android Startup. Po buildzie na ekranie logowania musi być widać **Wersja 1.1.2**.

## Przed buildem (Firebase)

1. Firebase Console → **Firestore → Rules** → wklej `firestore.rules` → **Publish**
2. Firebase Console → **Storage → Rules** → wklej `storage.rules` → **Publish**
3. Authentication: włączone **Email link (passwordless)**

## Build APK (EAS)

Na komputerze (w folderze projektu), zalogowany do Expo:

```bash
npm install
npx eas-cli login
npx eas-cli build -p android --profile production
```

Po zakończeniu EAS poda link do pobrania **APK**.

Profil `preview` też buduje APK (do testów):

```bash
npx eas-cli build -p android --profile preview
```

## Zastąpienie starej wersji

1. Pobierz nowy APK na telefon (albo wyślij sobie mailem / Drive).
2. Otwórz plik → **Zainstaluj** / **Zaktualizuj** (nad starą apką).
3. Uruchom → zaloguj się jako admin (`peter58289@gmail.com`).
4. Menu → **Dostęp do aplikacji** → **Wgraj najnowszy APK do aplikacji** (ten sam plik, który właśnie zbudowałeś).
5. Od tej pory rozsyłasz update przez **Wyślij aplikację (APK + instrukcja)** albo **Dodaj dostęp i wyślij APK**.

## Kierowcy ze starą wersją

- Stara apka **bez logowania** działa dalej, aż zainstalują nowy APK.
- Po instalacji nowego APK muszą się zalogować (imię i nazwisko + e-mail + link).
- Jeśli nie dodałeś ich wcześniej przez „Dodaj dostęp od razu”, pojawią się na liście oczekujących — zatwierdź dostęp.

## Uwagi

- Nie odinstalowuj starej apki przed update — lepiej nadpisać instalacją, żeby zachować lokalne dane.
- Jeśli Android odmówi instalacji, sprawdź, czy pakiet / podpis jest ten sam (ten sam projekt EAS / te same credentials).
