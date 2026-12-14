export type MusicalObjectType =
  | "track"
  | "device"
  | "chain"
  | "parameter"
  | "clip_slot"
  | "clip"
  | "scene"
  | "cue_point"
  | "take_lane"
  | "browser_item";

export type MusicalObjectEntity = {
  id: string;
  type: MusicalObjectType;
  name: string;
  parent_id: string;
  index: number;
  kind?: string;
  display_value?: number | string | null;
  is_quantized?: boolean;
  selected_note_ids?: readonly string[];
  location?: "session" | "arrangement";
};

export type MusicalContextSnapshot = {
  session_id: string;
  entities: readonly MusicalObjectEntity[];
  visible_track_ids?: readonly string[];
  tracks?: readonly {
    index: number;
    name: string;
    devices?: readonly string[];
    clips?: readonly (string | null)[];
    mute?: boolean;
    solo?: boolean;
    arm?: boolean;
  }[];
  scenes?: readonly { index: number; name: string }[];
  selected_track_id?: string | null;
  selected_device_id?: string | null;
  selected_scene_id?: string | null;
  selected_clip_slot_id?: string | null;
  selected_clip_id?: string | null;
  selected_browser_item_id?: string | null;
};

export type MusicalObjectParent = {
  entityId: string;
  entityType: MusicalObjectType;
};

export type MusicalObjectReference = {
  authority: "ableton-live";
  sessionId: string;
  entityId: string;
  entityType: MusicalObjectType;
  parent: MusicalObjectParent | null;
};

export type LastMusicalObjectValue = {
  reference: MusicalObjectReference;
  name: string;
  ancestors: readonly MusicalObjectParent[];
  source: "selection" | "execution";
};

const selectionIds = (snapshot: MusicalContextSnapshot): Array<string | null | undefined> => [
  snapshot.selected_browser_item_id,
  snapshot.selected_clip_id,
  snapshot.selected_clip_slot_id,
  snapshot.selected_device_id,
  snapshot.selected_track_id,
  snapshot.selected_scene_id,
];

const pathFor = (
  entity: MusicalObjectEntity,
  snapshot: MusicalContextSnapshot
): { parent: MusicalObjectParent | null; ancestors: MusicalObjectParent[] } | null => {
  const ancestors: MusicalObjectParent[] = [];
  const seen = new Set([entity.id]);
  let parentId = entity.parent_id;

  while (parentId !== snapshot.session_id) {
    if (seen.has(parentId)) return null;
    seen.add(parentId);
    const parent = snapshot.entities.find((candidate) => candidate.id === parentId);
    if (!parent) return null;
    ancestors.push({ entityId: parent.id, entityType: parent.type });
    parentId = parent.parent_id;
  }

  return { parent: ancestors[0] ?? null, ancestors };
};

const isVisible = (
  entity: MusicalObjectEntity,
  ancestors: readonly MusicalObjectParent[],
  snapshot: MusicalContextSnapshot
): boolean => {
  if (!snapshot.visible_track_ids) return true;
  const trackId = entity.type === "track"
    ? entity.id
    : ancestors.find((ancestor) => ancestor.entityType === "track")?.entityId;
  return !trackId || snapshot.visible_track_ids.includes(trackId);
};

const isSameParent = (
  left: MusicalObjectParent | null,
  right: MusicalObjectParent | null
): boolean => left?.entityId === right?.entityId && left?.entityType === right?.entityType;

export class LastMusicalObject {
  private value: LastMusicalObjectValue | null = null;
  private sessionId: string | null = null;
  private selectionKey: string | null = null;

  get current(): LastMusicalObjectValue | null {
    return this.value;
  }

  clear(): void {
    this.value = null;
  }

  reset(): void {
    this.value = null;
    this.sessionId = null;
    this.selectionKey = null;
  }

  set(entityId: string, snapshot: MusicalContextSnapshot, source: LastMusicalObjectValue["source"]): boolean {
    const entity = snapshot.entities.find((candidate) => candidate.id === entityId);
    if (!entity) return false;
    const path = pathFor(entity, snapshot);
    if (!path || !isVisible(entity, path.ancestors, snapshot)) return false;
    this.sessionId = snapshot.session_id;
    this.value = {
      reference: {
        authority: "ableton-live",
        sessionId: snapshot.session_id,
        entityId: entity.id,
        entityType: entity.type,
        parent: path.parent,
      },
      name: entity.name,
      ancestors: path.ancestors,
      source,
    };
    return true;
  }

  synchronize(snapshot: MusicalContextSnapshot): boolean {
    const newSession = this.sessionId !== snapshot.session_id;
    if (newSession) {
      this.clear();
      this.selectionKey = null;
    }
    this.sessionId = snapshot.session_id;

    const selectionKey = JSON.stringify(selectionIds(snapshot));
    const selectionChanged = this.selectionKey !== selectionKey;
    this.selectionKey = selectionKey;

    if (this.value) {
      const current = snapshot.entities.find((entity) =>
        entity.id === this.value?.reference.entityId &&
        entity.type === this.value.reference.entityType);
      const path = current && pathFor(current, snapshot);
      const visible = current && path && isVisible(current, path.ancestors, snapshot);
      const sameAncestors = path?.ancestors.length === this.value.ancestors.length &&
        path.ancestors.every((parent, index) => {
          const previous = this.value?.ancestors[index];
          return previous?.entityId === parent.entityId && previous.entityType === parent.entityType;
        });
      if (!current || !path || !visible || !isSameParent(this.value.reference.parent, path.parent) || !sameAncestors) {
        this.clear();
      } else {
        this.value = { ...this.value, name: current.name };
      }
    }

    if (selectionChanged) {
      const selected = selectionIds(snapshot).find((id): id is string =>
        typeof id === "string" && snapshot.entities.some((entity) => entity.id === id));
      if (selected) this.set(selected, snapshot, "selection");
      else this.clear();
    }
    return selectionChanged;
  }

  resolve(entityId: string, snapshot: MusicalContextSnapshot): LastMusicalObjectValue | null {
    const entity = snapshot.entities.find((candidate) => candidate.id === entityId);
    const path = entity && pathFor(entity, snapshot);
    if (!entity || !path || !isVisible(entity, path.ancestors, snapshot)) return null;
    return {
      reference: {
        authority: "ableton-live",
        sessionId: snapshot.session_id,
        entityId: entity.id,
        entityType: entity.type,
        parent: path.parent,
      },
      name: entity.name,
      ancestors: path.ancestors,
      source: "selection",
    };
  }
}
