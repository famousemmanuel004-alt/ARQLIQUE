import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";


export type WorkspaceKind =
  | "personal"
  | "institution"
  | "organisation"
  | "examination_body"
  | "studio"
  | "nest"
  | "tehra";

export interface WorkspaceSelection {
  version: 1;
  kind: WorkspaceKind;
  id: string | null;
  name: string;
  role: string | null;
  institutionId: string | null;
  organizationId: string | null;
}

export interface WorkspaceSelectionInput {
  kind: WorkspaceKind;
  id?: string | null;
  name?: string;
  role?: string | null;
  institutionId?: string | null;
  organizationId?: string | null;
}

interface WorkspaceContextValue {
  workspace: WorkspaceSelection;
  isPersonalWorkspace: boolean;
  isInstitutionWorkspace: boolean;
  selectWorkspace: (input: WorkspaceSelectionInput) => void;
  clearWorkspace: () => void;
  refreshWorkspace: () => void;
}

const STORAGE_KEY = "arqlique-workspace-context";

const LEGACY_INSTITUTION_KEY = "acadence-selected-institution";
const LEGACY_ROLE_KEY = "acadence-selected-role";

const WORKSPACE_EVENT = "arqlique:workspace-change";

const DEFAULT_WORKSPACE: WorkspaceSelection = {
  version: 1,
  kind: "personal",
  id: null,
  name: "Personal workspace",
  role: null,
  institutionId: null,
  organizationId: null,
};

const VALID_WORKSPACE_KINDS: WorkspaceKind[] = [
  "personal",
  "institution",
  "organisation",
  "examination_body",
  "studio",
  "nest",
  "tehra",
];

function normalizeWorkspace(
  value: unknown,
): WorkspaceSelection | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<WorkspaceSelection>;

  if (
    !candidate.kind ||
    !VALID_WORKSPACE_KINDS.includes(candidate.kind)
  ) {
    return null;
  }

  return {
    version: 1,
    kind: candidate.kind,
    id:
      typeof candidate.id === "string"
        ? candidate.id
        : null,
    name:
      typeof candidate.name === "string" &&
      candidate.name.trim()
        ? candidate.name.trim()
        : "Workspace",
    role:
      typeof candidate.role === "string"
        ? candidate.role
        : null,
    institutionId:
      typeof candidate.institutionId === "string"
        ? candidate.institutionId
        : null,
    organizationId:
      typeof candidate.organizationId === "string"
        ? candidate.organizationId
        : null,
  };
}

function readWorkspace(): WorkspaceSelection {
  if (typeof window === "undefined") {
    return DEFAULT_WORKSPACE;
  }

  try {
    const storedValue = sessionStorage.getItem(STORAGE_KEY);

    const storedWorkspace = storedValue
      ? normalizeWorkspace(JSON.parse(storedValue))
      : null;

    // Maintain compatibility with existing institution portals.
    const legacyInstitutionId = sessionStorage.getItem(
      LEGACY_INSTITUTION_KEY,
    );

    const legacyRole = sessionStorage.getItem(
      LEGACY_ROLE_KEY,
    );

    if (
      legacyInstitutionId &&
      (
        !storedWorkspace ||
        storedWorkspace.kind !== "institution" ||
        storedWorkspace.id !== legacyInstitutionId
      )
    ) {
      return {
        version: 1,
        kind: "institution",
        id: legacyInstitutionId,
        name: "Institution workspace",
        role: legacyRole,
        institutionId: legacyInstitutionId,
        organizationId: null,
      };
    }

    return storedWorkspace ?? DEFAULT_WORKSPACE;
  } catch {
    return DEFAULT_WORKSPACE;
  }
}

function persistWorkspace(
  workspace: WorkspaceSelection,
): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(workspace),
    );

    // Maintain backward compatibility with existing portals.
    if (
      workspace.kind === "institution" &&
      workspace.id
    ) {
      sessionStorage.setItem(
        LEGACY_INSTITUTION_KEY,
        workspace.id,
      );

      if (workspace.role) {
        sessionStorage.setItem(
          LEGACY_ROLE_KEY,
          workspace.role,
        );
      } else {
        sessionStorage.removeItem(LEGACY_ROLE_KEY);
      }
    } else {
      sessionStorage.removeItem(LEGACY_INSTITUTION_KEY);
      sessionStorage.removeItem(LEGACY_ROLE_KEY);
    }

    window.dispatchEvent(
      new CustomEvent(WORKSPACE_EVENT, {
        detail: workspace,
      }),
    );
  } catch (error) {
    console.error(
      "Unable to save ARQLIQUE workspace context:",
      error,
    );
  }
}

const WorkspaceContext =
  createContext<WorkspaceContextValue | undefined>(
    undefined,
  );

export function WorkspaceProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [workspace, setWorkspace] =
    useState<WorkspaceSelection>(readWorkspace);

  const refreshWorkspace = useCallback(() => {
    setWorkspace(readWorkspace());
  }, []);

  const selectWorkspace = useCallback(
    (input: WorkspaceSelectionInput) => {
      if (input.kind !== "personal" && !input.id) {
        throw new Error(
          "A workspace ID is required for this workspace type.",
        );
      }

      const nextWorkspace: WorkspaceSelection = {
        version: 1,
        kind: input.kind,
        id: input.id ?? null,
        name:
          input.name?.trim() ||
          (
            input.kind === "personal"
              ? "Personal workspace"
              : "Workspace"
          ),
        role: input.role ?? null,
        institutionId:
          input.kind === "institution"
            ? input.id ?? null
            : input.institutionId ?? null,
        organizationId: input.organizationId ?? null,
      };

      persistWorkspace(nextWorkspace);
      setWorkspace(nextWorkspace);
    },
    [],
  );

  const clearWorkspace = useCallback(() => {
    persistWorkspace(DEFAULT_WORKSPACE);
    setWorkspace(DEFAULT_WORKSPACE);
  }, []);

  useEffect(() => {
    const handleWorkspaceChange = (event: Event) => {
      const customEvent =
        event as CustomEvent<WorkspaceSelection>;

      const nextWorkspace = normalizeWorkspace(
        customEvent.detail,
      );

      if (nextWorkspace) {
        setWorkspace(nextWorkspace);
      }
    };

    const handleStorageChange = () => {
      refreshWorkspace();
    };

    window.addEventListener(
      WORKSPACE_EVENT,
      handleWorkspaceChange,
    );

    window.addEventListener(
      "storage",
      handleStorageChange,
    );

    window.addEventListener(
      "focus",
      handleStorageChange,
    );

    return () => {
      window.removeEventListener(
        WORKSPACE_EVENT,
        handleWorkspaceChange,
      );

      window.removeEventListener(
        "storage",
        handleStorageChange,
      );

      window.removeEventListener(
        "focus",
        handleStorageChange,
      );
    };
  }, [refreshWorkspace]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      workspace,
      isPersonalWorkspace:
        workspace.kind === "personal",
      isInstitutionWorkspace:
        workspace.kind === "institution",
      selectWorkspace,
      clearWorkspace,
      refreshWorkspace,
    }),
    [
      workspace,
      selectWorkspace,
      clearWorkspace,
      refreshWorkspace,
    ],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);

  if (!context) {
    throw new Error(
      "useWorkspace must be used inside WorkspaceProvider.",
    );
  }

  return context;
}