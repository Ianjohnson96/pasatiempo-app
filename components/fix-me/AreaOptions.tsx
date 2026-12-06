import { groupAreas } from "@/lib/maintenance/areas";
import type { Area } from "@/lib/maintenance/types";

// The areas of a <select>, under their groups' names (Settings → Areas sets
// both). No hooks, so server and client screens can both use it.
export default function AreaOptions({ areas, wholeGroups = false }: { areas: readonly Area[]; wholeGroups?: boolean }) {
  return (
    <>
      {groupAreas(areas).map(({ group, areas: list }) => (
        <optgroup key={group.key} label={group.label}>
          {wholeGroups && <option value={group.key}>All of {group.label}</option>}
          {list.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
