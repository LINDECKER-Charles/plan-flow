import type { Document, Field, Step } from '../model';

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

export type Action = 'save' | 'finish' | 'reopen' | 'freeze';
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
  doc.title = doc.title.trim();
  if (!doc.title) return { message: 'Donnez un titre au document.' };
  if (action === 'freeze') {
    if (!doc.steps.length) return { message: 'Ajoutez une étape avant de figer ce modèle.' };
    doc.frozen = true;
  }
  if (action === 'finish') {
    const step = doc.steps[index];
    if (!step || doc.kind !== 'publication' || index !== doc.steps.findIndex((s) => !s.done)) {
      return { message: 'Validez d’abord les étapes précédentes.' };
    }
    step.done = true;
  }
  if (action === 'reopen') {
    for (const step of doc.steps.slice(index)) {
      step.done = false;
      step.doneAt = step.doneBy = null;
    }
  }
  for (const [i, step] of doc.steps.entries()) {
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
