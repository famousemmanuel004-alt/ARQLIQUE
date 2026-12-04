import type {
  ArcadeScreenContextValue,
} from "./ArcadeScreenContext";

export interface ArcadeContextPayload {
  environment: {
    application: string;
    product: string;
    currentPage: string;
    currentRoute: string;
    screenTitle: string;
  };

  selectedEntity?: {
    type: string;
    id: string;
  };

  availableActions: {
    id: string;
    description: string;
  }[];

  contextMetadata: {
    capturedAt: string;
    contextVersion: string;
    source: "dom";
  };
}

const MAX_TEXT_LENGTH = 200;

function cleanText(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }

  return value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .trim()
    .slice(0, MAX_TEXT_LENGTH);
}

export function buildArcadeContext(
  screen: ArcadeScreenContextValue
): ArcadeContextPayload {
  const selectedEntity =
    screen.selectedEntity?.type &&
    screen.selectedEntity?.id
      ? {
          type: cleanText(screen.selectedEntity.type),
          id: cleanText(screen.selectedEntity.id),
        }
      : undefined;

  const availableActions = screen.availableActions
    .filter(
      (action) =>
        action.id &&
        action.description
    )
    .map((action) => ({
      id: cleanText(action.id),
      description: cleanText(action.description),
    }))
    .filter(
      (action) =>
        action.id.length > 0 &&
        action.description.length > 0
    );

  return {
    environment: {
      application: "ARQLIQUE",
      product: cleanText(screen.product),
      currentPage: cleanText(screen.page),
      currentRoute: cleanText(screen.route),
      screenTitle: cleanText(screen.screenTitle),
    },

    selectedEntity,

    availableActions,

    contextMetadata: {
      capturedAt: new Date().toISOString(),
      contextVersion: "1.0.0",
      source: "dom",
    },
  };
}

/**
 * Converts screen context into a readable
 * description for ARCADE's AI intelligence layer.
 */
export function describeArcadeContext(
  context: ArcadeContextPayload
): string {
  const environment = context.environment;

  const actions =
    context.availableActions.length > 0
      ? context.availableActions
          .map(
            (action) =>
              `- ${action.description} (${action.id})`
          )
          .join("\n")
      : "No registered actions detected.";

  const entity = context.selectedEntity
    ? `${context.selectedEntity.type}: ${context.selectedEntity.id}`
    : "No selected record.";

  return `
CURRENT ARQLIQUE ENVIRONMENT

Application: ${environment.application}
Product: ${environment.product}
Current Page: ${environment.currentPage}
Route: ${environment.currentRoute}
Screen Title: ${environment.screenTitle}

SELECTED RECORD
${entity}

AVAILABLE INTERFACE ACTIONS
${actions}

INSTRUCTIONS
Use this information to understand the user's current
working environment.

Do not assume that an action is authorized merely
because it appears in the interface.

Verify permissions and available backend operations
before executing any action.

Do not invent information that is not present in
the supplied context or retrieved application data.
`.trim();
}