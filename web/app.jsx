import { useState } from "react";
import { createRoot } from "react-dom/client";
import "./app.css";
const labels = {
  idle: "Ожидание запуска",
  sending: "Отправляем запрос",
  queued: "В очереди",
  running: "Собираем цитаты",
  done: "Готово",
  failed: "Ошибка",
};
const sample = "https://quotes.toscrape.com/";
async function request(path, signal, options) {
  const response = await fetch(path, { signal, ...options });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw Error(data?.error || "Ошибка API, HTTP " + response.status);
  return data;
}
function App() {
  const [url, setUrl] = useState(sample + "scroll");
  const [state, status] = useState("idle");
  const [quotes, show] = useState([]);
  const [error, warn] = useState("");
  const [id, identify] = useState("");
  const busy = ["queued", "running", "sending"].includes(state);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    show([]);
    warn("");
    identify("");
    status("sending");
    const signal = AbortSignal.timeout(105000);
    try {
      const { job_id } = await request("/jobs", signal, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!job_id) throw Error("API не вернул номер задания");
      identify(job_id);
      status("queued");
      const path = "/jobs/" + job_id;
      while (true) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const job = await request(path, signal);
        if (job.status === "failed")
          throw Error(job.error || "Скрапер не смог обработать страницу");
        if (job.status === "done") {
          const result = await request(path + "/result", signal);
          if (!Array.isArray(result.quotes))
            throw Error("Неожиданный формат результата");
          show(result.quotes);
          status("done");
          return;
        }
        if (!["queued", "running"].includes(job.status))
          throw Error("Неизвестный статус задания");
        status(job.status);
      }
    } catch (e) {
      status("failed");
      warn(
        signal.aborted
          ? "Время ожидания истекло. Попробуйте ещё раз."
          : e instanceof TypeError
            ? "Нет связи с сервером. Проверьте подключение."
            : e.message,
      );
    }
  }
  return (
    <>
      <header>
        <strong>
          <span>”</span> Цитатник
        </strong>
        <a href="https://github.com/StefanWoolf/quotes-scraper/tree/feat/cloud-async-service">
          GitHub ↗
        </a>
      </header>
      <main>
        <aside>
          <form onSubmit={submit}>
            <h1>Сбор цитат</h1>
            <label htmlFor="url">Адрес страницы</label>
            <input
              id="url"
              type="url"
              required
              disabled={busy}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <small>Выберите страницу quotes.toscrape.com</small>
            <nav>
              {[
                ["Все цитаты", "scroll"],
                ["Страница 1", "page/1/"],
                ["Страница 2", "page/2/"],
              ].map(([label, path]) => (
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={url === sample + path}
                  onClick={() => setUrl(sample + path)}
                  key={path}
                >
                  {label}
                </button>
              ))}
            </nav>
            <button className="start" disabled={busy}>
              {busy
                ? "Выполняется…"
                : state === "failed"
                  ? "Повторить"
                  : "Собрать цитаты"}
            </button>
          </form>
          <section aria-live="polite" className={state}>
            <b>{labels[state]}</b>{" "}
            {["idle", "sending"].includes(state) ? null : <code>{state}</code>}
            {error && <p role="alert">{error}</p>}
            {id && (
              <small>
                ID задания
                <br />
                {id}
              </small>
            )}
          </section>
        </aside>
        <article>
          <h2>Результат {quotes.length > 0 && <em>{quotes.length}</em>}</h2>
          {!quotes.length ? (
            <div className="empty">
              <svg
                width="98"
                height="90"
                viewBox="0 0 98 90"
                aria-hidden="true"
              >
                <g fill="white" stroke="#90aaa5" strokeWidth="2">
                  <rect
                    x="17"
                    y="12"
                    width="56"
                    height="65"
                    rx="7"
                    transform="rotate(-12 45 45)"
                  />
                  <rect
                    x="27"
                    y="11"
                    width="56"
                    height="69"
                    rx="7"
                    transform="rotate(6 55 45)"
                  />
                </g>
                <text
                  x="39"
                  y="61"
                  fill="#148570"
                  fontFamily="Georgia"
                  fontSize="48"
                >
                  ”
                </text>
                <path
                  d="M40 57l27 3M39 64l19 2"
                  stroke="#90aaa5"
                  strokeWidth="2"
                />
              </svg>
              <h3>
                {busy
                  ? labels[state]
                  : error
                    ? "Не удалось получить цитаты"
                    : "Здесь появятся цитаты"}
              </h3>
              {busy
                ? "Результат обновится автоматически."
                : error
                  ? "Проверьте адрес и повторите запрос."
                  : "Укажите адрес и нажмите «Собрать цитаты»."}
            </div>
          ) : (
            quotes.map((q, i) => (
              <figure key={i}>
                <blockquote>{q.text}</blockquote>
                <figcaption>{q.author}</figcaption>
                <footer>
                  {q.tags.map((t) => (
                    <span key={t}>#{t} </span>
                  ))}
                </footer>
              </figure>
            ))
          )}
        </article>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
