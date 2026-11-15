# Instrukcja obsługi aplikacji AdBlue

**Wersja aplikacji:** 1.0.0  
**Data instrukcji:** czerwiec 2026

---

## 1. Czym jest aplikacja?

Aplikacja **AdBlue** służy kierowcom i dyspozytorom do prowadzenia **tur transportowych** z produktem AdBlue. Umożliwia:

- rejestrowanie **załadunków** i **rozładunków**,
- skanowanie **zleceń rozładunku** aparatem (OCR — odczyt tekstu ze zdjęcia),
- śledzenie **stanu zbiornika** (ile litrów zostało),
- **nawigację** do adresów (Google Maps, TomTom),
- **dokumentację** miejsca (notatki, zdjęcia),
- **archiwum** zakończonych tur i **eksport raportu PDF**.

Dane są zapisywane **lokalnie na telefonie** (nie wymagają stałego internetu do pracy).

---

## 2. Instalacja i uruchomienie

### Wersja dla siebie i znajomych (APK)

1. Pobierz plik **APK** z linku otrzymanego po buildzie EAS (Expo).
2. Na telefonie zezwól na instalację z **nieznanego źródła**, jeśli Android o to poprosi.
3. Zainstaluj i uruchom aplikację **adblue-apka**.

### Wersja deweloperska (Expo Go)

- Można testować przez **Expo Go**, ale niektóre funkcje (dyktowanie notatek, pełna nawigacja TomTom) działają **lepiej w zainstalowanym APK**.

### Wymagane uprawnienia

Przy pierwszym użyciu aplikacja może poprosić o:

| Uprawnienie | Do czego |
|-------------|----------|
| **Aparat** | Skanowanie zleceń, zdjęcia dokumentacji |
| **Galeria** | Dodawanie zdjęć z pamięci |
| **Lokalizacja** | Nawigacja TomTom |
| **Mikrofon** | Dyktowanie notatek (tylko w buildzie natywnym) |

---

## 3. Ekran główny — trzy zakładki

U góry ekranu znajdują się trzy zakładki:

| Zakładka | Opis |
|----------|------|
| **Aktywna tura** | Bieżąca tura w trasie — załadunki, rozładunki, zakończenie |
| **Kolejna tura** | Tura **przygotowana** z wyprzedzeniem (zeskanowane zlecenia przed zakończeniem bieżącej) |
| **Archiwum** | Lista zakończonych tur, podgląd, PDF, usuwanie |

---

## 4. Pasek informacji o turze

Gdy aktywna jest tura, pod zakładkami widać **pasek statusu**:

| Pole | Znaczenie |
|------|-----------|
| **Tura #** | Numer bieżącej tury, data i nr załadunku |
| **Zbiornik** | Szacowana ilość AdBlue w cysternie |
| **Plan** | Suma planowanych litrów na wszystkich rozładunkach |
| **Rozł.** | Suma litrów już rozładowanych |
| **Zostało** | Ile AdBlue pozostało (czerwony kolor, gdy mniej niż 1000 L) |

Przy **Zbiornik** może być ikona **✎** — służy do **ręcznej korekty** ilości (patrz rozdział 12).

---

## 5. Rozpoczęcie nowej tury

1. Wejdź w zakładkę **Aktywna tura**.
2. Jeśli nie ma aktywnej tury, naciśnij **▶ Rozpocznij nową turę**.
3. W oknie potwierdzenia wybierz **Rozpocznij turę**.
4. Jeśli z poprzedniej tury została **reszta AdBlue**, aplikacja ją pokaże — zostanie uwzględniona przy pierwszym załadunku.

**Wskazówka:** Możesz najpierw **zeskanować zlecenia rozładunku**, a załadunek dodać później.

---

## 6. Załadunki

Sekcja **📦 Załadunki** — naciśnij nagłówek, aby rozwinąć/zwinąć formularz.

### 6.1. Rejestracja pojazdu

- **Ciągnik** i **Naczepa** — wpisz numery rejestracyjne (domyślny prefiks: `HEI DA `).
- Zapis następuje po zakończeniu edycji pola.

### 6.2. Dodanie załadunku

1. Rozwiń sekcję Załadunki.
2. Ustaw **datę** i **godzinę** załadunku.
3. Wpisz **Nr załadunku** (np. z dokumentu).
4. Wpisz **Miejsce załadunku** (np. Neuss).
5. Przy **pierwszym** załadunku tury możesz wpisać **Resztę z poprzedniej tury [L]**.
6. Wpisz **Ilość załadowana [L]**.
7. Naciśnij **💾 Zapisz załadunek**.

### 6.3. Karta załadunku (lista)

Każdy zapisany załadunek pojawia się jako **karta**:

- **Domyślnie zwinięta** — widać: miejsce, nr, datę, godzinę, litry.
- **Rozwiń** — pełny widok z notatkami i zdjęciami.
- **Edytuj** / **Usuń** — zmiana lub usunięcie wpisu.

### 6.4. Dokumentacja załadunku

Po rozwinięciu karty: **Rozwiń · Notatki i zdjęcia**

- **Notatka** — opis usterek, uwag ze stacji.
- **🎤 Dyktuj** — dyktowanie notatki (wymaga builda APK, nie działa w Expo Go).
- **📷 Dodaj zdjęcie** — aparat lub galeria (max 12 zdjęć).
- Dotknij **miniaturę**, aby powiększyć zdjęcie (szczypnięcie = zoom).

---

## 7. Rozładunki

Sekcja **Rozładunki** — lista zleceń do realizacji (max **30** na turę).

### 7.1. Dodawanie rozładunku — skan zlecenia

1. Naciśnij **Zeskanuj zlecenie**.
2. Aparat zrobi zdjęcie dokumentu zlecenia.
3. Aplikacja **odczyta adres i planowane litry** (OCR).
4. Sprawdź i popraw dane w oknie:
   - **Adres rozładunku**
   - **Planowane litry [L]**
5. Wybierz:
   - **Dodaj i skanuj kolejny** — zapisuje i od razu skanuje następne zlecenie,
   - **Dodaj i wróć** — zapisuje i wraca do listy.

Jeśli OCR nie odczyta poprawnie — wpisz adres i litry ręcznie.

### 7.2. Karta rozładunku — pełny widok

| Element | Opis |
|---------|------|
| **Status** | Oczekujący / Przyjazd / Rozładowany |
| **↑ ↓** | Zmiana kolejności rozładunków na liście |
| **Edytuj** | Zmiana adresu lub planowanych litrów |
| **Usuń** | Usunięcie rozładunku (z potwierdzeniem) |
| **Google Maps** | Otwiera nawigację Google |
| **TomTom** | Otwiera nawigację TomTom (wymaga zainstalowanej aplikacji TomTom) |
| **Plan** | Planowana ilość litrów |
| **Przyjazd** | Oznacza dotarcie na miejsce (status „w drodze”) |
| **Rozładowane [l]** | Wpisz faktyczną ilość i naciśnij **Zapisz** |
| **Różnica** | Różnica między planem a faktyczną ilością |

### 7.3. Zwinięta karta (po zapisaniu litrów)

Po zapisaniu rozładunku karta **automatycznie się zwija**. Widać:

- pełny **adres**,
- **Plan**, **Rozładowano**, **Różnica**, **godzina zakończenia**,
- informację o dokumentacji (jeśli jest).

Naciśnij **Rozwiń**, aby edytować lub zobaczyć szczegóły.

### 7.4. Dokumentacja rozładunku

Tak samo jak przy załadunku: notatki, zdjęcia, dyktowanie.

---

## 8. Kolejna tura (przygotowana)

Umożliwia **przygotowanie następnej tury**, gdy jeszcze jedziesz obecną.

1. W **Aktywnej turze** naciśnij **➕ Dodaj kolejną turę** (na dole ekranu).
2. Przejdź do zakładki **Kolejna tura**.
3. Skanuj zlecenia i opcjonalnie dodawaj załadunki — dane zapisują się w tury **przygotowanej**.
4. Po **zakończeniu bieżącej tury** przygotowana tura staje się **aktywna**.

**Anulowanie:** przycisk **Anuluj** w banerze lub **✕ Anuluj dodawanie tury** na dole.

---

## 9. Zakończenie tury

1. Upewnij się, że wszystkie rozładunki mają wpisane litry.
2. Naciśnij **✓ Zakończ turę i zapisz w archiwum**.
3. Potwierdź w oknie dialogowym.

Aplikacja:

- zapisze turę w **Archiwum**,
- zapamięta **pozostałą ilość AdBlue** na następną turę,
- jeśli jest **tura przygotowana** — aktywuje ją automatycznie.

---

## 10. Archiwum

Zakładka **Archiwum** — lista zakończonych tur.

| Akcja | Opis |
|-------|------|
| **Naciśnij turę** | Podgląd szczegółów (załadunki, rozładunki, przebieg trasy) |
| **📄** (przy liście) | Szybki eksport PDF |
| **📄 Generuj PDF** (w podglądzie) | Pełny raport tury |
| **🗑** | Trwałe usunięcie tury z archiwum |

### Raport PDF zawiera:

- dane tury (daty, rejestracje, reszta z poprzedniej tury),
- tabelę załadunków i rozładunków,
- notatki,
- zdjęcia dokumentacji,
- podsumowanie litrów.

Po naciśnięciu **Generuj PDF** pojawi się okno postępu, potem menu udostępniania (Zapisz na Dysku, Gmail itd.).

---

## 11. Anulowanie tury (tylko na starcie)

**✕ Anuluj dodawanie tury** — dostępne tylko gdy:

- jesteś w **Aktywnej turze**,
- **nie rozładowałeś jeszcze żadnych litrów**.

Usuwa całą turę i wszystkie wpisane dane.

---

## 12. Korekta ilości w zbiorniku

Gdy rzeczywista ilość w cysternie **różni się** od sumy załadunków:

1. Naciśnij ikonę **✎** przy polu **Zbiornik** na pasku statusu.
2. Wpisz **rzeczywistą ilość [L]**.
3. Naciśnij **💾 Zapisz korektę**.

Przy skorygowanej wartości obok litrów pojawi się **\***.

**Przywróć z załadunków** — cofa ręczną korektę i wraca do sumy z załadunków.

---

## 13. Typowy przebieg pracy (krok po kroku)

```
1. Rozpocznij nową turę
2. (Opcjonalnie) Dodaj kolejną turę do przygotowania
3. Zeskanuj zlecenia rozładunku (aparat)
4. Po załadunku — dodaj wpis załadunku (nr, miejsce, litry)
5. Jedź do pierwszego rozładunku → Google Maps / TomTom
6. Na miejscu → Przyjazd
7. Po rozładunku → wpisz litry → Zapisz
8. Dodaj notatki/zdjęcia jeśli trzeba
9. Powtarzaj pkt 5–8 dla kolejnych adresów
10. Zakończ turę → archiwum + PDF
```

---

## 14. Rozwiązywanie problemów

| Problem | Co zrobić |
|---------|-----------|
| OCR źle odczytał adres | Edytuj rozładunek ręcznie |
| TomTom nie otwiera się | Zainstaluj TomTom GO na telefonie; użyj Google Maps |
| Dyktowanie nie działa | Użyj zainstalowanego APK (nie Expo Go) |
| PDF się nie generuje | Poczekaj na modal postępu; przy wielu zdjęciach może trwać 1–2 min |
| Brak miejsca na zdjęcia | Max 12 zdjęć na załadunek/rozładunek |
| Limit rozładunków | Max 30 rozładunków na jedną turę |

---

## 15. Kontakt i aktualizacje

- **Aktualizacja APK:** pobierz nowy plik APK i zainstaluj (ta sama aplikacja, ten sam ID pakietu).
- **Dane:** przechowywane na telefonie — przy **odinstalowaniu** aplikacji dane zostaną usunięte. Przed usunięciem wygeneruj **PDF** z archiwum.

---

*Koniec instrukcji.*
