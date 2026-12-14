// Which model answers a message: the small one (Settings › Brain › Speed) for a short, plain request, the one the
// user picked for the rest. Rules only, no model asked: a few microseconds. On the brain bench Haiku did 29 of 30
// requests right and Sonnet 10 of 10, at the same speed (~2.3 s to the action) and ~20 times the price
// for Sonnet. So the small model takes what a model rarely gets wrong (a state, a plain order, a chat line), the big
// one what costs more when wrong: why and how, writing, fixing, installing, updating, cleaning, backups, pictures, long
// or multi-step messages. A short follow-up ("oui", "vas-y") stays with the model of the turn before.
export type Route = { small: boolean; why: string };

const HARD =
  /\b(pourquoi|why|expli\w*|comment\s+(?:ça|ca|faire|on)|how\s+(?:do|does|can|to)|compar\w*|analy\w*|d[eé]bog\w*|debug\w*|r[eé]pare\w*|fix(?:ing|ed)?|erreurs?|errors?|crash\w*|plant\w*|bugs?|marche\s+(?:pas|plus)|fonctionne\s+(?:pas|plus)|works?\s+no|doesn'?t\s+work|scripts?|code|programm\w*|[eé]cri[st]\w*|write|r[eé]dige\w*|r[eé]sum\w*|summari[sz]e|plan\w*|organis\w*|tradu\w*|translate|conseil\w*|advice|recommand\w*|recommend\w*|install\w*|d[eé]sinstall\w*|uninstall\w*|configur\w*|param[eè]tr\w*|sauvegard\w*|backups?|back\s+up|nettoi\w*|clean\w*|supprim\w*|efface\w*|delete|remove|mets?\s+[aà]\s+jour|mise\s+[aà]\s+jour|update|upgrade|cherche|search|trouve|find)\b/i;
const STEPS = /\b(puis|ensuite|apr[eè]s\s+(?:ça|ca)|et\s+apr[eè]s|then|after\s+that|and\s+then)\b/i;
const FOLLOW =
  /^(oui|ouais|non|ok|okay|d'accord|vas-y|go|yes|yep|no|nope|sure|fais-le|do\s+it|continue|encore|again|merci|thanks?)\b/i;
// longer than this, a message is rarely a plain request
const LONG = 160;

export function route(text: string, pictures: number, lastSmall: boolean | null): Route {
  const t = text.trim();
  if (pictures) return { small: false, why: 'a picture' };
  // HARD has no u flag, so its \b never stands before an accent ("écris"): it reads the text without them
  const hard = t.normalize('NFD').replace(/\p{M}/gu, '').match(HARD);
  const long = t.length > LONG || t.split('\n').length > 2;
  // a yes or a thanks that asks for nothing more (not "ok, pourquoi…")
  if (lastSmall !== null && ((FOLLOW.test(t) && !hard && !STEPS.test(t) && !long) || t.split(/\s+/).length <= 2))
    return { small: lastSmall, why: 'a follow-up' };
  if (long) return { small: false, why: 'long' };
  if (STEPS.test(t)) return { small: false, why: 'several steps' };
  if (hard) return { small: false, why: hard[0].toLowerCase() };
  return { small: true, why: 'plain' };
}
