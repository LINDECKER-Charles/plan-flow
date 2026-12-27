export type Channel = 'nexus' | 'youtube' | 'instagram' | 'tiktok' | 'other';
export type FieldKind = 'text' | 'url' | 'video' | 'image' | 'file';
export interface Field {
  linkFrom?: string;
  id: string;
  label: string;
  kind: FieldKind;
  min: number;
  max: number | null;
  values: string[];
}
export type Phase = 'preparation' | 'publication';
export interface Step {
  phase: Phase;
  dependsOn: string[];
  optional: boolean;
  skipped: boolean;
  id: string;
  title: string;
  channel: Channel;
  proofKind: 'url' | 'text';
  fields: Field[];
  proof: string;
  done: boolean;
  doneBy: string | null;
  doneAt: string | null;
}
export interface Document {
  id: string;
  rev: number;
  kind: 'template' | 'publication';
  title: string;
  notes: string;
  scheduledAt: string | null;
  icon: string | null;
  tags: string[];
  templateId: string | null;
  steps: Step[];
}
export interface HistoryEntry {
  rev: number;
  actor: string;
  at: string;
  action: string;
}
