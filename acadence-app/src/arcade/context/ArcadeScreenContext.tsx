import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export interface ArcadeScreenAction {
  id: string;
  description: string;
}

export interface ArcadeScreenEntity {
  type: string;
  id: string;
}

export interface ArcadeScreenContextValue {
  product: string;
  page: string;
  route: string;
  screenTitle: string;
  selectedEntity?: ArcadeScreenEntity;
  availableActions: ArcadeScreenAction[];
  capturedAt: string;
}

interface ArcadeScreenProviderProps {
  children: ReactNode;
}

const DEFAULT_CONTEXT: ArcadeScreenContextValue = {
  product: "arqlique",
  page: "unknown",
  route: window.location.pathname,
  screenTitle: document.title || "ARQLIQUE",
  availableActions: [],
  capturedAt: new Date().toISOString(),
};

const ArcadeScreenContext =
  createContext<ArcadeScreenContextValue>(DEFAULT_CONTEXT);

function readScreenContext(): ArcadeScreenContextValue {
  const root = document.querySelector<HTMLElement>(
    "[data-arcade-product]"
  );

  const product =
    root?.dataset.arcadeProduct || "arqlique";

  const page =
    root?.dataset.arcadePage || "unknown";

  const screenTitle =
    root?.dataset.arcadeTitle ||
    document.title ||
    "ARQLIQUE";

  const entityElement = root?.querySelector<HTMLElement>(
    "[data-arcade-entity][data-arcade-entity-id]"
  );

  const selectedEntity =
    entityElement?.dataset.arcadeEntity &&
    entityElement?.dataset.arcadeEntityId
      ? {
          type: entityElement.dataset.arcadeEntity,
          id: entityElement.dataset.arcadeEntityId,
        }
      : undefined;

  const actionElements = Array.from(
    root?.querySelectorAll<HTMLElement>(
      "[data-arcade-action][data-arcade-description]"
    ) || []
  );

  const availableActions: ArcadeScreenAction[] =
    actionElements
      .filter((element) => {
        return (
          !element.hasAttribute("disabled") &&
          element.getAttribute("aria-disabled") !== "true"
        );
      })
      .map((element) => ({
        id: element.dataset.arcadeAction || "",
        description:
          element.dataset.arcadeDescription || "",
      }))
      .filter((action) => action.id.length > 0);

  return {
    product,
    page,
    route: window.location.pathname,
    screenTitle,
    selectedEntity,
    availableActions,
    capturedAt: new Date().toISOString(),
  };
}

export function ArcadeScreenProvider({
  children,
}: ArcadeScreenProviderProps) {
  const [screenContext, setScreenContext] =
    useState<ArcadeScreenContextValue>(
      DEFAULT_CONTEXT
    );

  const refreshScreenContext = useCallback(() => {
    setScreenContext(readScreenContext());
  }, []);

  useEffect(() => {
    refreshScreenContext();

    const observer = new MutationObserver(() => {
      refreshScreenContext();
    });

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "data-arcade-product",
        "data-arcade-page",
        "data-arcade-title",
        "data-arcade-entity",
        "data-arcade-entity-id",
        "data-arcade-action",
        "data-arcade-description",
        "disabled",
        "aria-disabled",
      ],
    });

    const handleNavigation = () => {
      refreshScreenContext();
    };

    window.addEventListener("popstate", handleNavigation);
    window.addEventListener(
      "arcade:screen-refresh",
      handleNavigation
    );

    return () => {
      observer.disconnect();

      window.removeEventListener(
        "popstate",
        handleNavigation
      );

      window.removeEventListener(
        "arcade:screen-refresh",
        handleNavigation
      );
    };
  }, [refreshScreenContext]);

  const value = useMemo(
    () => screenContext,
    [screenContext]
  );

  return (
    <ArcadeScreenContext.Provider value={value}>
      {children}
    </ArcadeScreenContext.Provider>
  );
}

export function useArcadeScreen() {
  return useContext(ArcadeScreenContext);
}