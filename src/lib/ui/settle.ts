import { unstable_rethrow } from "next/navigation";

import { REFUSED } from "@/lib/origins";
import { refuse, type Refusal } from "@/lib/refusal";

/**
 * A Server Action's answer — or, when none arrived, a refusal saying so.
 *
 * An action refuses by returning a message. A request that never gets there
 * rejects instead: the server is restarting, the connection is gone, the page
 * is older than the server. Left alone, that rejection replaces the whole page
 * with an error screen, together with everything typed into it.
 *
 * One of these has something to say: `proxy.ts`, about an address that is not
 * configured. Next throws the text of such an answer.
 */
export async function settle<T>(answer: Promise<T>): Promise<T | Refusal> {
  try {
    return await answer;
  } catch (error) {
    // A redirect also arrives as a rejection, and is Next's to handle.
    unstable_rethrow(error);
    return refuse(
      error instanceof Error && error.message.startsWith(REFUSED)
        ? error.message
        : "Der Server hat nicht geantwortet. Lade die Seite neu und versuche es noch einmal.",
    );
  }
}
