export type MemoryWrite = {
  kind: string;
  content: string;
  confidence: number;
  source: string;
};

export type AssistantOutput = {
  text: string;
  speech: string;
  card?: any;
  state?: any;
  memoryWrites?: MemoryWrite[];
};

export type ChatInput = {
  sessionId: string;
  userId: string;
  text?: string;
  uiAction?: {
    type: string;
    payload?: any;
  };
};

export type ToolContext = {
  sessionId: string;
  userId: string;
  memory: string[];
};

export type ToolResult =
  | {
      ok: true;
      data?: any;
      speech?: string;
      card?: any;
      state?: any;
      memoryWrites?: MemoryWrite[];
    }
  | {
      ok: false;
      error?: string;
      speech?: string;
    };

export type Tool = {
  name: string;
  requiresConfirmation?: boolean;
  execute: (args: any, ctx: ToolContext) => Promise<ToolResult>;
};

export class Core {
  private tools = new Map<string, Tool>();

  registerTool(tool: Tool) {
    this.tools.set(tool.name, tool);
  }

  async run(input: ChatInput, ctx: ToolContext): Promise<AssistantOutput> {
    const text = input.text ?? "";
    const lower = text.toLowerCase();

    if (input.uiAction?.type === "confirm") {
      const payload = input.uiAction.payload ?? {};

      const tool = payload.tool
        ? this.tools.get(payload.tool)
        : undefined;

      if (tool) {
        return this.executeTool(tool, payload.args ?? {}, ctx);
      }
    }

    if (input.uiAction?.type === "tool") {
      const payload = input.uiAction.payload ?? {};

      const tool = payload.tool
        ? this.tools.get(payload.tool)
        : undefined;

      if (tool && !tool.requiresConfirmation) {
        return this.executeTool(tool, payload.args ?? {}, ctx);
      }
    }

    if (!lower.trim()) {
      return this.answer(
        "SurfingAlien Core online. Ask me to book a restaurant, build an app, or remember something."
      );
    }

    if (lower.startsWith("remember")) {
      const content = text.replace(/^remember\s*/i, "").trim();

      if (!content) {
        return this.answer("Tell me what to remember.");
      }

      return {
        text: "Noted. I’ll remember that.",
        speech: "Noted. I’ll remember that.",
        memoryWrites: [
          {
            kind: "preference",
            content,
            confidence: 0.82,
            source: ctx.sessionId
          }
        ]
      };
    }

    if (/(first|1st|option 1)/.test(lower)) {
      return this.executeByName(
        "booking_update",
        {
          action: "select",
          optionIndex: 1
        },
        ctx
      );
    }

    if (/(second|2nd|option 2)/.test(lower)) {
      return this.executeByName(
        "booking_update",
        {
          action: "select",
          optionIndex: 2
        },
        ctx
      );
    }

    if (/(third|3rd|option 3)/.test(lower)) {
      return this.executeByName(
        "booking_update",
        {
          action: "select",
          optionIndex: 3
        },
        ctx
      );
    }

    if (lower.includes("cancel")) {
      return this.executeByName(
        "booking_update",
        {
          action: "cancel"
        },
        ctx
      );
    }

    if (
      /(book|restaurant|table|dinner|lunch|reservation)/.test(lower)
    ) {
      return this.executeByName(
        "booking_update",
        {
          action: "update",
          text
        },
        ctx
      );
    }

    if (/(build|app|create)/.test(lower)) {
      return this.executeByName(
        "create_app",
        {
          prompt: text,
          style: "iron"
        },
        ctx
      );
    }

    return this.answer(
      "I’m online. Ask me to book a restaurant, build an app, or remember something."
    );
  }

  private answer(message: string): AssistantOutput {
    return {
      text: message,
      speech: message
    };
  }

  private async executeByName(
    name: string,
    args: any,
    ctx: ToolContext
  ): Promise<AssistantOutput> {
    const tool = this.tools.get(name);

    if (!tool) {
      return this.answer("That capability is not online yet.");
    }

    return this.executeTool(tool, args, ctx);
  }

  private async executeTool(
    tool: Tool,
    args: any,
    ctx: ToolContext
  ): Promise<AssistantOutput> {
    try {
      const result = await tool.execute(args, ctx);

      if (!result.ok) {
        const message =
          result.speech ?? "That action failed. I can try another route.";

        return {
          text: message,
          speech: message
        };
      }

      return {
        text: result.speech ?? "Done.",
        speech: result.speech ?? "Done.",
        card: result.card,
        state: result.state,
        memoryWrites: result.memoryWrites
      };
    } catch (error) {
      console.error(`[Tool:${tool.name}]`, error);

      return this.answer("Something slipped. Give me one more cue.");
    }
  }
}
