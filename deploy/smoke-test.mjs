// Ruft jede Seite so auf, wie es der Reverse Proxy tut: aus dessen Netz, beim
// Container und mit dem Namen der Installation im Host-Header.
//
// Die Datenbank enthält das Produkt aus test.sh. Dessen erfundene Schlüssel stehen
// hier in der Umgebung, damit sich prüfen lässt, dass sie in keiner Antwort sind.
import { request } from "node:http";

const { APP_ORIGINS, SERPAPI_KEY, ANTHROPIC_API_KEY, NTFY_TOPIC } = process.env;

const PAGES = {
  "/": "Testgerät",
  "/produkte": "123,45",
  "/produkte/1": "123,45",
  "/produkte/1/bearbeiten": "Testgerät",
  "/produkte/neu": "Beschreiben",
  "/produkte/neu?weg=formular": "Anlegen und suchen",
  "/review": "Fragen",
  "/alarme": "Alarme",
  "/laeufe": "Läufe",
  "/einstellungen": "hinterlegt",
  "/willkommen": "Willkommen",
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

const foreign = await ask("/produkte", "fremd.example");
check("ein fremder Name bekommt nichts zu sehen", foreign.status === 403);
