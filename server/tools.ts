import { nanoid } from "nanoid";
import type { Tool } from "./core";

type BookingSession = {
  state: string;
  slots: any;
  options: any[];
  selected: any;
};

const bookingSessions = new Map<string, BookingSession>();

function bookingKey(ctx: any) {
  return `${ctx.userId}:${ctx.sessionId}`;
}

function getBooking(ctx: any): BookingSession {
  const key = bookingKey(ctx);

  if (!bookingSessions.has(key)) {
    bookingSessions.set(key, {
      state: "IDLE",
      slots: {},
      options: [],
      selected: null
    });
  }

  return bookingSessions.get(key)!;
}

function extractSlots(text: string) {
  const lower = text.toLowerCase();
  const slots: any = {};

  const numberWords: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6
  };

  const partyMatch = lower.match(
    /(?:table for|party of|for)\s+(\d{1,2}|one|two|three|four|five|six)/
  );

  if (partyMatch) {
    const raw = partyMatch[1];

    slots.partySize = /^\d+$/.test(raw)
      ? Number(raw)
      : numberWords[raw];
  }

  const guestMatch = lower.match(
    /(\d{1,2})\s+(?:people|guests|persons|pax)/
  );

  if (guestMatch && !slots.partySize) {
    slots.partySize = Number(guestMatch[1]);
  }

  if (lower.includes("tonight")) {
    slots.date = "Today";
    slots.time = slots.time || "7:30 PM";
  }

  if (
    lower.includes("tomorrow night") ||
    lower.includes("tomorrow evening")
  ) {
    slots.date = "Tomorrow";
    slots.time = slots.time || "7:30 PM";
  } else if (lower.includes("tomorrow")) {
    slots.date = "Tomorrow";
  }

  if (lower.includes("today") && !slots.date) {
    slots.date = "Today";
  }

  const exactTime = lower.match(
    /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/
  );

  if (exactTime) {
    const hour = Number(exactTime[1]);
    const minute = exactTime[2] || "00";
    const meridian = exactTime[3].toUpperCase();

    slots.time = `${hour}:${minute} ${meridian}`;
  }

  const cuisines = [
    "japanese",
    "sushi",
    "italian",
    "mexican",
    "indian",
    "thai",
    "chinese",
    "korean",
    "french"
  ];

  for (const cuisine of cuisines) {
    if (lower.includes(cuisine)) {
      slots.cuisine =
        cuisine === "sushi"
          ? "Japanese"
          : cuisine.charAt(0).toUpperCase() + cuisine.slice(1);

      break;
    }
  }

  if (
    lower.includes("near me") ||
    lower.includes("close by") ||
    lower.includes("nearby")
  ) {
    slots.location = "Near me";
  }

  return slots;
}

function missingSlots(slots: any) {
  const missing: string[] = [];

  if (!slots.partySize) missing.push("party size");
  if (!slots.date) missing.push("date");
  if (!slots.time) missing.push("time");

  return missing;
}

function askForMissing(missing: string) {
  if (missing === "party size") {
    return "For how many people?";
  }

  if (missing === "date") {
    return "What date? Tonight or tomorrow?";
  }

  if (missing === "time") {
    return "What time should I book?";
  }

  return `I need the ${missing}.`;
}

function mockOptions(slots: any) {
  return [
    {
      id: "rest_001",
      name: "Nova Sushi",
      cuisine: slots.cuisine || "Japanese",
      distance: "1.2 km away",
      time: slots.time || "7:30 PM",
      tags: ["quiet", "fresh", "fast"]
    },
    {
      id: "rest_002",
      name: "Kuro House",
      cuisine: slots.cuisine || "Japanese",
      distance: "0.8 km away",
      time: slots.time || "8:00 PM",
      tags: ["cozy", "premium"]
    },
    {
      id: "rest_003",
      name: "Umami Deck",
      cuisine: slots.cuisine || "Japanese",
      distance: "1.5 km away",
      time: slots.time || "7:15 PM",
      tags: ["view", "casual"]
    }
  ];
}

export const bookingUpdateTool: Tool = {
  name: "booking_update",

  async execute(args: any, ctx) {
    const booking = getBooking(ctx);

    if (args.action === "cancel") {
      booking.state = "CANCELLED";
      booking.selected = null;

      return {
        ok: true,
        speech: "Booking cancelled."
      };
    }

    if (
      ["BOOKED", "CANCELLED"].includes(booking.state) &&
      (args.text || args.action === "update")
    ) {
      booking.state = "IDLE";
      booking.slots = {};
      booking.options = [];
      booking.selected = null;
    }

    const extracted = args.text ? extractSlots(args.text) : {};

    booking.slots = {
      ...booking.slots,
      ...extracted,
      ...(args.slots ?? {})
    };

    if (args.action === "select" || args.optionIndex || args.optionId) {
      const option = args.optionId
        ? booking.options.find((item) => item.id === args.optionId)
        : booking.options[(args.optionIndex ?? 1) - 1];

      if (!option) {
        return {
          ok: false,
          speech: "I could not find that option."
        };
      }

      booking.selected = option;
      booking.state = "CONFIRMING";

      const speech =
        `Confirm ${option.name}, ` +
        `${booking.slots.date ?? "selected date"}, ` +
        `${booking.slots.time ?? "selected time"}, ` +
        `party of ${booking.slots.partySize ?? 2}?`;

      return {
        ok: true,
        speech,
        card: {
          type: "booking_confirmation",
          title: "Confirm Booking",
          booking: {
            restaurantName: option.name,
            date: booking.slots.date ?? "TBD",
            time: booking.slots.time ?? "TBD",
            partySize: booking.slots.partySize ?? 2,
            status: "pending"
          }
        },
        state: {
          confirmationRequired: true,
          pendingTool: "booking_confirm",
          pendingArgs: {}
        }
      };
    }

    const missing = missingSlots(booking.slots);

    if (missing.length > 0) {
      booking.state = "COLLECTING";

      const question = askForMissing(missing[0]);

      return {
        ok: true,
        speech: question,
        card: {
          type: "generic",
          title: "Booking details needed",
          body: `Missing: ${missing.join(", ")}`
        }
      };
    }

    if (!booking.options.length) {
      booking.state = "SEARCHING";

      booking.options = mockOptions(booking.slots);

      booking.state = "PRESENTING_OPTIONS";

      return {
        ok: true,
        speech: "I found a few options.",
        card: {
          type: "booking_options",
          title: "Restaurant Options",
          options: booking.options
        }
      };
    }

    if (!booking.selected) {
      return {
        ok: true,
        speech: "Choose an option.",
        card: {
          type: "booking_options",
          title: "Restaurant Options",
          options: booking.options
        }
      };
    }

    return {
      ok: true,
      speech: "Booking state is ready.",
      state: {
        confirmationRequired: true,
        pendingTool: "booking_confirm",
        pendingArgs: {}
      }
    };
  }
};

export const bookingConfirmTool: Tool = {
  name: "booking_confirm",
  requiresConfirmation: true,

  async execute(_args: any, ctx) {
    const booking = getBooking(ctx);

    if (!booking.selected) {
      return {
        ok: false,
        speech: "No restaurant selected."
      };
    }

    booking.state = "BOOKED";

    return {
      ok: true,
      speech: `Done. You are booked at ${booking.selected.name}.`,
      card: {
        type: "booking_confirmation",
        title: "Booking Confirmed",
        booking: {
          restaurantName: booking.selected.name,
          date: booking.slots.date ?? "TBD",
          time: booking.slots.time ?? "TBD",
          partySize: booking.slots.partySize ?? 2,
          status: "confirmed"
        }
      },
      memoryWrites: [
        {
          kind: "episode",
          content:
            `Booked ${booking.selected.name} for ` +
            `${booking.slots.partySize ?? 2} on ` +
            `${booking.slots.date ?? "selected date"} at ` +
            `${booking.slots.time ?? "selected time"}.`,
          confidence: 0.88,
          source: ctx.sessionId
        }
      ]
    };
  }
};

export const createAppTool: Tool = {
  name: "create_app",

  async execute(args: any) {
    const prompt = args.prompt ?? "New app";

    const isTaskApp = /todo|task|habit|checklist/i.test(prompt);

    const manifest = {
      appId: `app_${nanoid(8)}`,
      name: prompt.slice(0, 48),
      theme: {
        mode: "dark",
        accent: "#37E6FF",
        style: args.style ?? "minimal"
      },
      screens: [
        {
          id: "home",
          title: "Home",
          components: [
            {
              type: "header",
              props: {
                text: prompt
              }
            },
            isTaskApp
              ? {
                  type: "taskList",
                  props: {
                    title: "Tasks"
                  }
                }
              : {
                  type: "card",
                  props: {
                    title: "Generated by SurfingAlien",
                    body: "This is a safe app shell."
                  }
                }
          ]
        }
      ]
    };

    return {
      ok: true,
      speech: "I generated a live app preview.",
      card: {
        type: "app_preview",
        title: "App Preview",
        manifest
      },
      memoryWrites: [
        {
          kind: "task",
          content: `User created app: ${manifest.name}`,
          confidence: 0.8,
          source: "app_builder"
        }
      ]
    };
  }
};
