---
name: session-handover
description: "Creates a compact, high-density state summary and handover prompt when a chat thread gets long or before starting a new session."
---

# Session Memory & Thread Handover

Use this skill when the user asks to summarize the thread, save session memory, or prepare a handover for a new chat window.

## Output Rules
Generate a single, copy-pasteable Markdown block in German (max. 40 lines) with the following exact structure:

```markdown
## Session-Übergabe: [Kurztitel der Aufgabe]

### 1. Aktueller Stand & Ziel
- **Issue / Branch:** #[Nr] (`dev`)
- **Ziel:** [1 Satz, was erreicht werden soll]
- **Erledigt:** [Stichpunkte der bereits geänderten Dateien & Funktionen]

### 2. Offene Punkte & Nächster Schritt
- [Konkreter nächster Arbeitsschritt mit exaktem Dateipfad/Zeilenbereich]

### 3. Wichtige Erkenntnisse & Stolpersteine
- [Nur Erkenntnisse aus diesem Thread, die nicht schon in den Instructions stehen, z. B. spezielle FHEM-Readings oder Test-Befehle]

### 4. Ausstehende Tests / Preflight
- [Konkrete Test-Befehle, die noch laufen müssen]
```

Do not include conversational filler before or after the block. Keep it ultra-concise so the next thread starts with minimal token overhead.
