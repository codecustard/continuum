export type Pos = { x: number; y: number; z?: number };

export type Hints = { palette?: string[]; mood?: string; style?: string; refs?: string[] };

/** Component name ("size", or "namespace/name") -> plain data. Engines read the ones they know, ignore the rest. */
export type Components = Record<string, Record<string, unknown>>;

export type ThingBase = {
  is: string;
  like?: string;
  name?: string;
  description: string;
  verbs?: string[];
  hints?: Hints;
  components?: Components;
};

export type Thing = ThingBase & { id: string; at?: Pos; count?: number; table?: string };

export type Exit = { to: string; dir?: string; description: string };

export type Place = {
  id: string;
  name: string;
  description: string;
  size: 'small' | 'medium' | 'large';
  exits?: Exit[];
  things?: Thing[];
  hints?: Hints;
};

export type Link = { world: string; door: string; description?: string };

export type Door = { id: string; place: string; at?: Pos; description: string; link?: Link };

export type Entry = {
  weight: number;
  nothing?: true;
  description?: string;
  thing?: ThingBase;
  size?: { min: number; max: number; unit: string };
  variants?: string[];
};

export type Table = { roll: 'continuum.roll/0'; verb?: string; entries: Entry[] };

export type Takeout = { from: string; description: string };

export type Chunk = { id: string; ref: string; description: string; places?: string[] };

export type WorldBody = {
  world: 'continuum.world/0';
  vocab: string;
  description: string;
  rating: 'everyone' | 'teen' | 'mature';
  start?: string;
  places: Place[];
  doors: Door[];
  tables?: Record<string, Table>;
  takeout?: Takeout[];
  chunks?: Chunk[];
  hints?: Hints;
};

export type Origin = { author: string; parent: string | null; game: string };

export type ContentRecord<B = unknown> = {
  schema: 'continuum.content/0';
  game: string;
  kind: string;
  id: string;
  name: string;
  origin: Origin;
  body: B;
  assets?: Record<string, string>;
  published: string;
  /** SPDX id or LicenseRef-…; absent means ask the author (docs/content.md "license"). */
  license?: string;
};

export type WorldRecord = ContentRecord<WorldBody> & { kind: 'world' };

export type Issue = { path: string; message: string };

export type ValidationResult = {
  ok: boolean;
  errors: Issue[];
  warnings: Issue[];
};
