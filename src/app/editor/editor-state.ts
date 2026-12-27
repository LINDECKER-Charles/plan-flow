import type { Document, Field, Step } from '../model';
import { handled } from '../documents';

export const tagLimit = 32;
export const tagLength = 48;

function tagKey(tag: string) {
  return tag.trim().normalize('NFC').toLocaleLowerCase('fr-FR');
}

// Keep the first spelling, including for a paste containing several tags.
export function addTags(tags: string[], input: string): string[] | string {
  const values = new Map<string, string>();
  for (const raw of [...tags, ...input.split(',')]) {
    const tag = raw.trim();
    const key = tagKey(tag);
    if (!tag || values.has(key)) continue;
    if ([...tag].length > tagLength)
      return 'Un tag peut contenir au maximum ' + tagLength + ' caractères.';
    if (values.size >= tagLimit)
      return (
        'Limite de ' + tagLimit + ' tags atteinte. Retirez un tag avant d’en ajouter un autre.'
      );
    values.set(key, tag);
  }
  return [...values.values()];
}

export function tagSuggestions(options: string[], tags: string[], query: string): string[] {
  const used = new Set(tags.map(tagKey));
  const term = tagKey(query);
  const matches: string[] = [];
  for (const option of options) {
    const key = tagKey(option);
    if (key && !used.has(key) && key.includes(term)) {
      matches.push(option.trim());
      used.add(key);
    }
    if (matches.length === 8) break;
  }
  return matches;
}

export function webUrl(value: string): boolean {
  if (!/^https?:\/\/\S+$/i.test(value)) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

function publicLink(value: string): boolean {
  if (!webUrl(value)) return false;
  const host = new URL(value).hostname.replace(/\.+$/, '');
  const mapped = host.match(/^\[::ffff:([0-9a-f]+):([0-9a-f]+)\]$/);
  if (mapped) {
    const high = parseInt(mapped[1]!, 16);
    const low = parseInt(mapped[2]!, 16);
    return publicIPv4([high >> 8, high & 255, low >> 8, low & 255].join('.'));
  }
  if (host.startsWith('[')) {
    return !/^\[(?:::1?\]|(?:f[cd]|ff)[0-9a-f]{2}:|fe[89ab][0-9a-f]:)/i.test(host);
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return publicIPv4(host);
  return host.includes('.') && !/\.(localhost|local)$/.test(host);
}

function publicIPv4(host: string) {
  return (
    !/^(?:127|10|192\.168|172\.(?:1[6-9]|2\d|3[01])|169\.254|22[4-9]|23\d)\./.test(host) &&
    host !== '0.0.0.0' &&
    host !== '255.255.255.255'
  );
}

function validFile(kind: Field['kind'], value: string): boolean {
  if (webUrl(value)) return true;
  if (!/^(?:[a-z]:[\\/]|\/|\\\\)/i.test(value)) return false;
  const name = value.split(/[\\/]/).at(-1);
  if (!name || name === '.' || name === '..') return false;
  if (kind === 'image') return /\.(png|jpe?g|webp|gif|bmp|svg|avif|heic|tiff?)$/i.test(name);
  if (kind === 'video') return /\.(mp4|mkv|webm|mov|avi|m4v|wmv|flv|mpe?g)$/i.test(name);
  return true;
}

export function filled(field: Field): boolean {
  const values = field.values.filter((v) => v.trim()).map((v) => v.trim());
  return (
    values.length >= field.min &&
    (field.max === null || values.length <= field.max) &&
    values.every(
      (v) => field.kind === 'text' || (field.kind === 'url' ? webUrl(v) : validFile(field.kind, v)),
    )
  );
}

export function progress(step: Step): string {
  const required = step.fields.filter((f) => f.min > 0);
  if (!required.length) return 'Aucun champ requis';
  const count = required.filter(filled).length;
  return count === required.length
    ? 'Contenu prêt'
    : count + '/' + required.length + (required.length === 1 ? ' champ prêt' : ' champs prêts');
}

export function requirement(field: Field): string {
  if (field.min === 0) return field.max === null ? 'Facultatif' : 'Facultatif · max. ' + field.max;
  if (field.min === field.max) return field.min === 1 ? 'Requis' : field.min + ' requis';
  return field.max === null ? 'Min. ' + field.min : field.min + ' à ' + field.max;
}

// A pending preparation cannot be inserted ahead of a completed or skipped publication.
export function preparationLocked(steps: Step[]): boolean {
  return steps.some((step) => step.phase === 'publication' && handled(step));
}

export function placeInPhase(steps: Step[], step: Step, phase: Step['phase']): number {
  const previous = steps.indexOf(step);
  if (handled(step) || (phase === 'preparation' && preparationLocked(steps))) return previous;
  if (previous >= 0) steps.splice(previous, 1);
  step.phase = phase;
  const target =
    phase === 'publication'
      ? steps.length
      : steps.findLastIndex((s) => s.phase === 'preparation') + 1;
  steps.splice(target, 0, step);
  return target;
}

export function canMove(steps: Step[], index: number, delta: -1 | 1): boolean {
  const step = steps[index];
  const target = steps[index + delta];
  return !!step && !!target && !handled(step) && !handled(target) && step.phase === target.phase;
}

export type Action = 'save' | 'finish' | 'reopen' | 'skip';
export type Issue = { message: string; step?: number; setup?: boolean };

function countValid(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 4294967295;
}

function stepIssue(step: Step, index: number): Issue | undefined {
  const fail = (message: string, setup = false) => ({
    message: 'Étape ' + (index + 1) + ' · ' + message,
    step: index,
    setup,
  });
  if (!step.title.trim()) return fail('Donnez un nom à cette étape.', true);
  for (const [i, field] of step.fields.entries()) {
    if (!field.label.trim()) return fail('Nommez le champ ' + (i + 1) + '.', true);
    const name = '« ' + field.label + ' » ';
    if (
      !countValid(field.min) ||
      (field.max !== null && (!countValid(field.max) || field.max === 0 || field.max < field.min))
    ) {
      return fail(
        name +
          'nécessite un minimum entier positif ou nul et un maximum vide ou au moins égal à 1 et au minimum.',
        true,
      );
    }
    if (field.max !== null && field.values.length > field.max) {
      return fail(
        name +
          'dépasse le maximum de ' +
          field.max +
          '. Retirez une valeur ou augmentez la limite.',
      );
    }
    if (!step.done) continue;
    if (field.values.length < field.min)
      return fail(
        name +
          'est incomplet. Ajoutez au moins ' +
          field.min +
          (field.min === 1 ? ' valeur.' : ' valeurs.'),
      );
    if (field.kind === 'url' && !field.values.every(webUrl)) {
      return fail(name + 'doit contenir des liens HTTP ou HTTPS valides, sans identifiants.');
    }
    if (
      field.kind !== 'url' &&
      field.kind !== 'text' &&
      !field.values.every((v) => validFile(field.kind, v))
    ) {
      return fail(
        name + 'attend un chemin complet vers un fichier du type choisi ou un lien HTTP(S).',
      );
    }
  }
  if (step.done && !step.proof.trim()) return fail('Ajoutez une preuve avant de valider.');
  if (step.done && step.proofKind === 'url' && !publicLink(step.proof)) {
    return fail('La preuve doit être un lien public HTTP ou HTTPS valide, sans identifiants.');
  }
  return undefined;
}

// Only commit the transition once the store has accepted the revision.
export function prepare(draft: Document, action: Action, index: number): Document | Issue {
  const doc = structuredClone(draft);
  const tags = addTags(doc.tags, '');
  if (typeof tags === 'string') return { message: tags };
  doc.tags = tags;
  doc.title = doc.title.trim();
  if (!doc.title) return { message: 'Donnez un titre au document.' };
  if (action === 'finish' || action === 'skip') {
    const step = doc.steps[index];
    if (!step || doc.kind !== 'publication' || index !== doc.steps.findIndex((s) => !handled(s))) {
      return { message: 'Traitez d’abord les étapes précédentes.' };
    }
    if (action === 'skip' && !step.optional) {
      return { message: 'Cette étape est obligatoire.' };
    }
    step.done = action === 'finish';
    step.skipped = action === 'skip';
  }
  if (action === 'reopen') {
    for (const step of doc.steps.slice(index)) {
      step.done = false;
      step.skipped = false;
      step.doneAt = step.doneBy = null;
    }
  }
  let pending = false;
  let publication = false;
  for (const [i, step] of doc.steps.entries()) {
    if (publication && step.phase === 'preparation') {
      return { message: 'Placez les préparations avant les publications.', step: i, setup: true };
    }
    publication ||= step.phase === 'publication';
    if (step.skipped && (!step.optional || step.done)) {
      return { message: 'Seule une étape facultative non validée peut être passée.', step: i };
    }
    if (handled(step) && (pending || doc.kind === 'template')) {
      return { message: 'Traitez les étapes de la publication dans l’ordre.', step: i };
    }
    pending ||= !handled(step);
    step.title = step.title.trim();
    if (step.proofKind === 'url') step.proof = step.proof.trim();
    for (const field of step.fields) {
      field.label = field.label.trim();
      field.values = field.values
        .filter((v) => v.trim())
        .map((v) => (field.kind === 'text' ? v : v.trim()));
    }
    const error = stepIssue(step, i);
    if (error) return error;
  }
  return doc;
}
