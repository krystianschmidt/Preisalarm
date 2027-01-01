// Ruft jede Seite so auf, wie es der Reverse Proxy tut: aus dessen Netz, beim
// Container und mit dem Namen der Installation im Host-Header.
//
// Die Datenbank enthält das Produkt aus test.sh. Dessen erfundene Schlüssel stehen
// hier in der Umgebung, damit sich prüfen lässt, dass sie in keiner Antwort sind.
import { request } from "node:http";

const { APP_ORIGINS, SERPAPI_KEY, ANTHROPIC_API_KEY, NTFY_TOPIC } = process.env;
// Steht im Image, und diese Prüfung läuft in demselben.
const commit = process.env.APP_VERSION?.split("-g").at(-1).replace(/^v/, "");

const PAGES = {
  "/": "Testgerät",
  "/produkte": "123,45",
  "/produkte/1": "123,45",
  "/produkte/1/bearbeiten": "Testgerät",
  "/produkte/1/verlauf.csv": "123,45",
  "/produkte/neu": "Beschreiben",
  "/produkte/neu?weg=formular": "Anlegen und suchen",
  "/produkte/neu?weg=formular&vorlage=1": "Testgerät (Kopie)",
  "/review": "Fragen",
  "/alarme": "Alarme",
  "/laeufe": "Suchläufe",
  "/einstellungen": "hinterlegt",
  "/willkommen": "Willkommen",
  "/manifest.webmanifest": "symbol-192.png",
};

function ask(path, host = APP_ORIGINS) {
  return new Promise((resolve, reject) => {
    const options = { host: "preisalarm", port: 3000, path, headers: { host } };
    request(options, async (answer) => {
      let text = "";
      for await (const part of answer.setEncoding("utf8")) text += part;
      resolve({ status: answer.statusCode, text });
    })
      .on("error", reject)
      .end();
  });
}

function check(what, holds) {
  if (!holds) throw new Error(what);
  console.log(`ok: ${what}`);
}

for (const [path, expected] of Object.entries(PAGES)) {
  const { status, text } = await ask(path);
  check(`${path} antwortet`, status === 200);
  check(`${path} zeigt „${expected}“`, text.includes(expected));
  check(
    `${path} konnte die Datenbank lesen`,
    !text.includes("Daten konnten nicht geladen werden"),
  );
  check(
    `${path} verrät keinen Schlüssel`,
    ![SERPAPI_KEY, ANTHROPIC_API_KEY, NTFY_TOPIC].some((key) =>
      text.includes(key),
    ),
  );
}

if (commit) {
  const { text } = await ask("/einstellungen");
  check(`die Seite nennt ihre Version, ${commit}`, text.includes(commit));
}

// Sie liegen außerhalb des Programms und fehlen im Image, ohne dass etwas ausfällt.
const { icons } = JSON.parse((await ask("/manifest.webmanifest")).text);
for (const { src } of icons) {
  check(`${src} ist da`, (await ask(src)).status === 200);
}

const foreign = await ask("/produkte", "fremd.example");
check("ein fremder Name bekommt nichts zu sehen", foreign.status === 403);
