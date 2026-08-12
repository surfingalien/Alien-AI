import { useEffect, useState } from "react";

const sessionId = `session_${Math.random().toString(36).slice(2)}`;
const userId = "user_local";

export default function App() {
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState("idle");
  const [pending, setPending] = useState<any>(null);
  const [tab, setTab] = useState("booking");
  const [memories, setMemories] = useState<any[]>([]);

  async function loadMemories() {
    try {
      const res = await fetch(`/api/memory/${userId}`);
      const data = await res.json();

      setMemories(data);
    } catch {
      setMemories([]);
    }
  }

  useEffect(() => {
    loadMemories();
  }, []);

  function addMessage(role: string, text: string, extra?: any) {
    setMessages((prev) => [
      ...prev,
      {
        role,
        text,
        ...extra
      }
    ]);
  }

  async function send(request: any, userText?: string) {
    if (userText) {
      addMessage("user", userText);
    }

    setStatus("thinking");

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          sessionId,
          userId,
          ...request
        })
      });

      const data = await res.json();

      addMessage("assistant", data.text, {
        card: data.card,
        state: data.state
      });

      if (
        data.state?.confirmationRequired &&
        data.state?.pendingTool
      ) {
        setPending({
          tool: data.state.pendingTool,
          args: data.state.pendingArgs ?? {}
        });
      } else {
        setPending(null);
      }

      if (data.card?.type === "app_preview") {
        setTab("app");
      }

      if (
        data.card?.type === "booking_options" ||
        data.card?.type === "booking_confirmation"
      ) {
        setTab("booking");
      }

      await loadMemories();
    } catch {
      addMessage("assistant", "Core link lost. Check the server.");
    } finally {
      setStatus("idle");
    }
  }

  function submit() {
    const text = input.trim();

    if (!text) return;

    setInput("");

    send({ text }, text);
  }

  function confirmAction() {
    if (!pending) return;

    send(
      {
        uiAction: {
          type: "confirm",
          payload: pending
        }
      },
      "Confirm action"
    );
  }

  function cancelAction() {
    setPending(null);

    addMessage("assistant", "Cancelled.");
  }

  function selectOption(index: number) {
    send(
      {
        uiAction: {
          type: "tool",
          payload: {
            tool: "booking_update",
            args: {
              action: "select",
              optionIndex: index + 1
            }
          }
        }
      },
      `Select option ${index + 1}`
    );
  }

  async function deleteMemory(id: string) {
    await fetch(`/api/memory/${id}`, {
      method: "DELETE"
    });

    await loadMemories();
  }

  async function togglePin(id: string) {
    await fetch(`/api/memory/${id}/pin`, {
      method: "POST"
    });

    await loadMemories();
  }

  async function editMemory(memory: any) {
    const next = prompt("Correct memory:", memory.content);

    if (!next) return;

    await fetch(`/api/memory/${memory.id}/correct`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        content: next
      })
    });

    await loadMemories();
  }

  return (
    <div className="shell">
      <aside className="left">
        <div className="panel">
          <h3>Core</h3>
          <div className="status">status: {status}</div>
        </div>

        <div className="panel" style={{ flex: 1 }}>
          <h3>Memory Vault</h3>

          {memories.length === 0 && (
            <div className="muted">
              No memories yet. Try: “Remember I prefer quiet restaurants.”
            </div>
          )}

          {memories.map((memory) => (
            <div
              key={memory.id}
              className={`memory ${memory.pinned ? "pinned" : ""}`}
            >
              <div className="memory-text">
                <strong>{memory.kind}</strong>
                <br />
                {memory.content}
              </div>

              <div className="memory-actions">
                <button
                  className="small"
                  onClick={() => togglePin(memory.id)}
                >
                  {memory.pinned ? "Unpin" : "Pin"}
                </button>

                <button
                  className="small alt"
                  onClick={() => editMemory(memory)}
                >
                  Edit
                </button>

                <button
                  className="small"
                  onClick={() => deleteMemory(memory.id)}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </aside>

      <main className="panel main">
        <div className="top">
          <div>
            <h1>SurfingAlien Core</h1>
            <p className="subtitle">
              Compact assistant. Booking, app builder, and memory online.
            </p>
          </div>
        </div>

        <div className="messages">
          {messages.map((message, index) => (
            <div key={index} className={`msg ${message.role}`}>
              <div>{message.text}</div>

              {message.card && (
                <Card card={message.card} onSelectOption={selectOption} />
              )}
            </div>
          ))}
        </div>

        {pending && (
          <div className="row" style={{ marginBottom: 12 }}>
            <button onClick={confirmAction}>Confirm</button>
            <button className="alt" onClick={cancelAction}>
              Cancel
            </button>
          </div>
        )}

        <div className="row">
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                submit();
              }
            }}
            placeholder="Try: Book a restaurant for two tomorrow night. Build a todo app. Remember I like quiet places."
          />

          <button onClick={submit}>Send</button>
        </div>
      </main>

      <aside className="right">
        <div className="panel" style={{ flex: 1 }}>
          <div className="tabs">
            <button
              className={`tab ${tab === "booking" ? "active" : ""}`}
              onClick={() => setTab("booking")}
            >
              Booking
            </button>

            <button
              className={`tab ${tab === "app" ? "active" : ""}`}
              onClick={() => setTab("app")}
            >
              App Builder
            </button>
          </div>

          <div className={tab === "booking" ? "" : "hidden"}>
            <div className="muted">
              Ask SurfingAlien to book a restaurant.
            </div>
          </div>

          <div className={tab === "app" ? "" : "hidden"}>
            <div className="muted">
              Ask SurfingAlien to build an app.
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

function Card({ card, onSelectOption }: any) {
  if (!card) return null;

  if (card.type === "generic") {
    return (
      <div className="card">
        <div className="card-title">{card.title}</div>
        <div className="muted">{card.body}</div>
      </div>
    );
  }

  if (card.type === "booking_options") {
    return (
      <div className="card">
        <div className="card-title">{card.title}</div>

        {card.options.map((option: any, index: number) => (
          <div key={option.id} className="option">
            <div>
              <div className="option-name">{option.name}</div>
              <div className="option-meta">
                {option.cuisine} • {option.distance} • {option.time}
              </div>
            </div>

            <button className="small" onClick={() => onSelectOption(index)}>
              Select
            </button>
          </div>
        ))}
      </div>
    );
  }

  if (card.type === "booking_confirmation") {
    return (
      <div className="card">
        <div className="card-title">{card.title}</div>

        <div className="option-name">{card.booking.restaurantName}</div>

        <div className="option-meta">
          {card.booking.date} • {card.booking.time} •{" "}
          {card.booking.partySize} guests
        </div>
      </div>
    );
  }

  if (card.type === "app_preview") {
    return <AppPreview manifest={card.manifest} />;
  }

  return null;
}

function AppPreview({ manifest }: any) {
  const [tasks, setTasks] = useState([
    {
      id: 1,
      title: "Sample task",
      done: false
    }
  ]);

  const [value, setValue] = useState("");

  function addTask() {
    const clean = value.trim();

    if (!clean) return;

    setTasks((prev) => [
      ...prev,
      {
        id: Date.now(),
        title: clean,
        done: false
      }
    ]);

    setValue("");
  }

  function toggleTask(id: number) {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id
          ? {
              ...task,
              done: !task.done
            }
          : task
      )
    );
  }

  const screen = manifest.screens?.[0];

  return (
    <div className="app-preview">
      <div className="app-topbar">{manifest.name}</div>

      <div className="app-body">
        {screen?.components?.map((component: any, index: number) => {
          if (component.type === "header") {
            return <h3 key={index}>{component.props?.text}</h3>;
          }

          if (component.type === "card") {
            return (
              <div key={index} className="card">
                <div className="card-title">{component.props?.title}</div>
                <div className="muted">{component.props?.body}</div>
              </div>
            );
          }

          if (component.type === "taskList") {
            return (
              <div key={index}>
                <div className="row" style={{ marginBottom: 8 }}>
                  <input
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    placeholder="Add task"
                  />

                  <button className="small" onClick={addTask}>
                    Add
                  </button>
                </div>

                {tasks.map((task) => (
                  <label
                    key={task.id}
                    className={`task ${task.done ? "done" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={task.done}
                      onChange={() => toggleTask(task.id)}
                    />

                    <span>{task.title}</span>
                  </label>
                ))}
              </div>
            );
          }

          return null;
        })}
      </div>
    </div>
  );
}
