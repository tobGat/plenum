# Datenschutzrichtlinie – Plenum

**Stand: 11. Dezember 2026**

Plenum ist eine Unterrichts-App für Lehrkräfte: Folien, Aufgaben, Umfragen, Wortwolken,
offene Antworten und Quizfragen, bei denen die Klasse mit ihren eigenen Geräten im
**lokalen Netzwerk** mitmacht. Diese Richtlinie erklärt, welche Daten dabei verarbeitet
werden – und welche **nicht**.

## Grundsatz: Alles bleibt im Klassenzimmer

- Plenum läuft auf dem Computer der Lehrkraft. Dieser Computer ist zugleich der Server,
  mit dem sich die Geräte der Schüler:innen im selben Netzwerk (WLAN/LAN) verbinden.
- Es gibt **kein Benutzerkonto**, **keinen Cloud-Dienst**, **keine Telemetrie**, **kein
  Tracking** und **keine Werbung**.
- Ins Internet geht nur, was die Lehrkraft ausdrücklich nutzt: ein verlinktes Video, die
  Bildsuche oder eine Website-Folie. Am Mac prüft der Starter beim Start zusätzlich bei GitHub,
  ob es eine neue Version gibt (siehe „Verbindungen ins Internet“).
- Der Anbieter erhält **keine** Daten von Lehrkräften oder Schüler:innen.

## Verantwortlicher

Anbieter der App: Tobias Gatterbauer · Kontakt: t.gatterbauer@proton.me

Weil alle Daten ausschließlich auf dem Computer der Lehrkraft und den Geräten der Klasse
verarbeitet werden, hat der Anbieter darauf keinen Zugriff. Im Sinne der DSGVO ist die
nutzende Lehrkraft bzw. ihre Schule für die im Unterricht verarbeiteten Daten
verantwortlich.

## Welche Daten verarbeitet Plenum?

1. **Lektionen** – die Inhalte, die die Lehrkraft erstellt oder importiert. Sie liegen als
   `.plenum`-Dateien im Ordner *Dokumente\Plenum-Lektionen* (in den Einstellungen änderbar).
   Eigene Bilder auf Folien werden verkleinert in diese Datei eingebettet; die Geräte der
   Klasse erhalten sie nur, solange die Lektion präsentiert wird.
2. **Antworten der Klasse** – Stimmen bei Umfragen, Skalenwerte, Begriffe für die
   Wortwolke, offene Antworten und Fragen der Klasse (Freitext), Rangfolgen, im Diagramm-Labor
   abgegebene Diagramme mit Schlagzeile (einzeln gezeigt, aber ohne Namen), Lösungen von
   Aufgaben und Quizantworten mit Punkten. Sie werden während der Präsentation verarbeitet und als **„Stand“** auf dem
   Computer der Lehrkraft gespeichert (automatisch und auf Wunsch unter einem Namen), damit
   eine Stunde später fortgesetzt werden kann. Stände enthalten keine Namen und keine
   Spitznamen. Exportiert die Lehrkraft Folien „mit Ergebnissen“ als PDF, enthält diese
   Datei die zusammengefassten Antworten (ohne Namen und Spitznamen; Begriffe und
   Freitexte nur, soweit sie freigegeben sind) und liegt dort, wo die Lehrkraft sie speichert.
   **Umfragen, Skalen, Wortwolken und offene Antworten** werden immer nur zusammengefasst
   gezeigt und keiner Person zugeordnet.
3. **Zufällige Gerätekennung** – jedes Schülergerät erzeugt beim ersten Besuch eine
   zufällige Zeichenfolge und speichert sie im Browser (Local Storage). Damit bleiben
   Antworten nach dem Neuladen der Seite zugeordnet. Die Kennung enthält **keinen Namen**
   und keine Gerätedaten.
4. **Spitznamen und Auswertung je Spitzname** – enthält eine Lektion Aufgaben mit richtig
   oder falsch (z. B. Multiple Choice, Richtig/Falsch, Zuordnen, Lückentext, Rätsel) oder Quizfragen,
   wählen die Schüler:innen beim Beitreten selbst einen Spitznamen (2–16 Zeichen, mit
   Wortfilter; die Lehrkraft kann ihn ändern oder entfernen). Die Seite bittet darum, nicht
   den vollen Namen zu verwenden. Der Spitzname erscheint in der Rangliste des Quiz. Die
   Lehrkraft kann außerdem, solange die Präsentation läuft, eine Übersicht „Ergebnisse je
   Spitzname“ als PDF speichern: Sie zeigt je Spitzname, welche Aufgaben und Quizfragen
   richtig oder falsch beantwortet wurden. Diese Datei liegt dort, wo die Lehrkraft sie
   speichert. Spitznamen werden **nur während der Präsentation** im Arbeitsspeicher gehalten
   und **nicht** in Stände gespeichert; nach dem Beenden ist die Zuordnung nicht mehr möglich.
   Das Gerät des Kindes merkt sich den gewählten Spitznamen im Browser (Local Storage), damit er
   beim nächsten Thema nicht neu eingegeben werden muss; er verschwindet mit den Website-Daten
   der Seite.
5. **Anwesenheit** – die Schülerseite meldet, ob sie gerade im Vordergrund ist oder ob auf
   einen anderen Tab oder ein anderes Programm gewechselt wurde. Die Lehrkraft sieht daraus
   **nur eine Anzahl** („3 nicht in Plenum“), nicht, welches Gerät es ist. Plenum sieht
   nicht, was auf dem Gerät sonst geöffnet ist, und speichert diese Angabe nicht. Das gilt
   auch, wenn die Klasse über eine Website-Folie auf einer anderen Seite arbeitet.
6. **Klassenlisten im Tafelmodus** – präsentiert die Lehrkraft ohne Geräte der Klasse („An der
   Tafel“), kann sie eine Liste mit Vornamen eingeben, damit ein Glücksrad auswählt, wer an die
   Tafel kommt. Diese Listen liegen **nur auf dem Computer der Lehrkraft** im Datenordner der
   App (`klassen.json`) – nicht im Lektionsordner, also auch nicht in einem Cloud-Ordner. Sie
   werden an kein anderes Gerät und nicht ins Internet gesendet und stehen in keiner Lektion,
   keinem Stand, keiner Sicherung und nicht im Fehlerprotokoll. Wer gezogen wurde
   und wer in welchem Team ist, steht nur im Arbeitsspeicher, solange die Präsentation läuft.
   Antworten an der Tafel werden ohne Namen gezählt. Nur wenn die Lehrkraft am Ende selbst
   „Ergebnisse je Kind“ als PDF speichert, entsteht eine Datei mit Namen und Antworten (erster
   Versuch, richtig oder falsch); sie liegt dort, wo die Lehrkraft sie speichert. Empfehlung: nur
   Vornamen verwenden.
7. **Fehlerprotokoll** – eine lokale Textdatei mit technischen Meldungen (z. B. Start,
   Fehler), höchstens etwa 1 MB, ältere Einträge werden überschrieben. Sie enthält keine
   Antworten der Klasse.

IP-Adressen der Geräte werden nur für den Verbindungsaufbau verwendet und **nicht
gespeichert**.

## Übertragung im lokalen Netzwerk

- Die Geräte der Klasse verbinden sich über **unverschlüsseltes HTTP** direkt mit dem
  Computer der Lehrkraft; eine Internetverbindung ist dafür nicht nötig (außer für
  Website-Folien, siehe unten). Im selben
  Netzwerk könnten Dritte den Datenverkehr grundsätzlich mitlesen. Empfehlung: ein
  geschütztes Schul-WLAN oder einen Hotspot mit Passwort verwenden und in offenen
  Antworten keine sensiblen persönlichen Daten erfragen.
- Die Geräte der Klasse erhalten **den Inhalt nur der gerade gezeigten Folie**, dazu die Überschriften
  der Folien als Gliederung – nicht die ganze Lektion und bei Quizfragen keine Lösung vor der Auflösung.
- Der Lehrkraft-Bereich (Bearbeiten, Präsentieren, Auswertungen) ist **nur am Computer der
  Lehrkraft** erreichbar und durch einen bei jedem Programmstart neu erzeugten, zufälligen
  Schlüssel geschützt.
- Plenum öffnet für die Klasse die Netzwerk-Ports 3080–3089 (eingehend, nur für Plenum).

## Verbindungen ins Internet

Plenum stellt von sich aus **keine Verbindung ins Internet** her. Die Geräte der
Schüler:innen laden nichts aus dem Internet – außer die Lehrkraft setzt eine Website-Folie
ein oder schreibt einen Link in einen Text. Ausnahmen:

- **Video-Folien:** Hat die Lehrkraft auf einer Folie ein Video verlinkt (z. B. von
  YouTube), lädt Plenum es **erst nach ihrem Klick auf „Video abspielen“** – und nur auf dem
  Computer der Lehrkraft. Dabei wird eine Verbindung zum Anbieter des Videos aufgebaut (bei
  YouTube über die datensparsame Adresse *youtube-nocookie.com*; es gelten die
  Datenschutzbestimmungen von Google). Die Geräte der Schüler:innen zeigen nur die Aufträge
  zum Video und verbinden sich **nicht** mit dem Anbieter.
- **Bildsuche:** Sucht die Lehrkraft in einem Bild-Dialog „Im Internet“, sendet ihr Computer
  den **Suchbegriff** an *Wikimedia Commons* (Wikimedia Foundation) bzw. *Openverse*
  (WordPress Foundation) und lädt Vorschaubilder und das gewählte Bild von dort bzw. von der
  Quelle, die Openverse nennt (z. B. Flickr). Dabei werden – wie bei jedem Abruf im Internet –
  die IP-Adresse des Computers und eine neutrale Programmkennung („Plenum“ mit Versionsnummer) übertragen, sonst
  nichts: keine Lektion, keine Namen, keine Antworten. Das Bild wird verkleinert in die
  Lektion eingebettet; die Geräte der Klasse bekommen es vom Computer der Lehrkraft. Vor der
  ersten Suche weist Plenum darauf hin; in den Einstellungen lässt sich die Bildsuche
  abschalten. Suchbegriffe werden nicht gespeichert.
- **Website-Folien:** Mit dem Folientyp „Website“ lässt die Lehrkraft die Klasse auf einer
  Seite im Internet arbeiten. Nur bei diesem Folientyp bekommen die Geräte der
  Schüler:innen eine Internetadresse: Sie zeigen einen Knopf, der die Seite in einem neuen Tab
  öffnet – oder, wenn die Lehrkraft das einschaltet, die Seite direkt in der Folie. Dann
  verbindet sich **das Gerät des Kindes direkt mit dieser Website**; es gelten deren
  Datenschutzbestimmungen (IP-Adresse, Cookies, gegebenenfalls Anmeldung). Plenum gibt dabei
  nichts weiter – weder Spitznamen noch Antworten, auch nicht die Adresse, von der das Kind
  kommt – und sieht nicht, was auf der Website geschieht. Welche Website geöffnet wird,
  entscheidet allein die Lehrkraft; sie bzw. die Schule prüft, ob die Seite im Unterricht
  verwendet werden darf. Am Beamer zeigt Plenum Adresse und QR-Code; die Seite selbst lädt der
  Computer der Lehrkraft erst nach ihrem Klick.
- **Installation und Updates** erfolgen unter Windows über den Microsoft Store; dabei gelten
  die Datenschutzbestimmungen von Microsoft. Auf dem **Mac** wird Plenum mit einem
  Installations-Script eingerichtet: Bei der Installation und bei jedem Start fragt der Mac
  der Lehrkraft bei *GitHub* nach der neuesten Version und lädt bei Bedarf Plenum (GitHub),
  Node.js (nodejs.org) und die Bausteine der App (npm, Electron). Dabei wird – wie bei jedem
  Abruf im Internet – die IP-Adresse des Computers übertragen, sonst nichts: keine Lektion,
  keine Namen, keine Antworten. Ohne Internet startet die bisherige Version. Für **Linux**
  lädt die Lehrkraft ein Paket von *GitHub* herunter; die installierte App prüft nicht
  selbst auf Updates.
- **Links** (auf einer Quellen-Folie oder von der Lehrkraft in einen Text geschrieben, z. B. in
  eine Aufgabe) öffnen sich nur nach einem Klick in einem neuen Tab bzw. im Standardbrowser –
  auch auf den Geräten der Schüler:innen. Dann verbindet sich das Gerät direkt mit dieser
  Website; Plenum gibt dabei nichts weiter, auch nicht die Adresse, von der das Kind kommt.
- **KI-Funktion:** Plenum erzeugt nur einen Text (Prompt), den die Lehrkraft selbst in
  einen KI-Chat ihrer Wahl kopiert, und liest die eingefügte Antwort wieder ein. Plenum
  sendet dabei nichts; für den KI-Dienst gelten dessen eigene Bedingungen. Bitte keine
  personenbezogenen Daten von Schüler:innen in Prompts einfügen.
- **Material für den KI-Chat** (z. B. eigene Arbeitsblätter oder Unterlagen): Plenum erhält diese
  Dateien nicht. Die Lehrkraft gibt in Plenum nur an, dass sie Material anhängt, und hängt
  es im KI-Chat selbst an. Bitte nur Material verwenden, das an den KI-Dienst weitergegeben
  werden darf, und keine Fotos oder Namen von Schüler:innen.
- **Übersetzungshilfe:** Für Kinder, die Deutsch erst lernen, kann die Lehrkraft die Texte einer
  Lektion vorab übersetzen lassen – auf demselben Weg wie bei der KI-Funktion: Der Auftrag für den
  KI-Chat enthält nur die Texte der Lektion, keine Daten von Schüler:innen. Die Übersetzungen
  liegen danach in der Lektion; die Geräte der Klasse laden dafür nichts aus dem Internet. Wählt
  ein Kind am Gerät eine Sprache, merkt sich sein Browser diese Wahl (Local Storage). Der Computer
  der Lehrkraft kennt sie nur während der Präsentation im Arbeitsspeicher, um die passenden
  Übersetzungen mitzuschicken; sie wird nicht in Stände gespeichert und der Lehrkraft nicht angezeigt.

## Aufbewahrung und Löschen

- **Stände** lassen sich in der Präsentation über *Speichern* einzeln löschen. Beim
  Löschen einer Lektion werden auch ihre Stände gelöscht.
- **Klassenlisten** lassen sich im Dialog „An der Tafel präsentieren“ einzeln löschen
  (Papierkorb neben der Klasse).
- **Übersichten je Kind oder je Spitzname** (PDF) sind gewöhnliche Dateien auf dem Computer der
  Lehrkraft; sie werden gelöscht wie jede andere Datei.
- **„Rangliste löschen“** (Moderationsfenster) entfernt alle Quizpunkte. Einzelne Spitznamen kann die Lehrkraft dort entfernen; mit dem Beenden der Präsentation sind alle Spitznamen gelöscht.
- **Deinstallation:** Windows entfernt die App-Daten (Stände, Einstellungen, Protokoll).
  Lektionen im Ordner *Dokumente\Plenum-Lektionen* bleiben erhalten und können dort gelöscht werden.
- **Schülergeräte:** Die Gerätekennung verschwindet, wenn die Website-Daten der
  Plenum-Adresse im Browser gelöscht werden.

## Kinder

Plenum wird von Lehrkräften im Unterricht eingesetzt. Schüler:innen benötigen weder ein
Konto noch eine E-Mail-Adresse noch ihren echten Namen.

## Änderungen

Wird diese Richtlinie geändert, steht die aktuelle Fassung an dieser Stelle; das Datum oben
zeigt den Stand.

## Kontakt

Fragen zum Datenschutz: t.gatterbauer@proton.me
