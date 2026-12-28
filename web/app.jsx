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

async function request(path, signal, options) {
  const response = await fetch(path, { signal, ...options });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw Error(data?.error || "Ошибка API, HTTP " + response.status);
  return data;
}

function App() {
  const [job, setJob] = useState({ status: "idle" });
  const { status, id, error, quotes = [] } = job;
  const busy = ["sending", "queued", "running"].includes(status);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const url = event.currentTarget.elements.url.value;
    setJob({ status: "sending" });
    const signal = AbortSignal.timeout(105000);
    try {
      const { job_id } = await request("/jobs", signal, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!job_id) throw Error("API не вернул номер задания");
      const path = "/jobs/" + job_id;
      let state = { status: "queued" };
      while (state.status === "queued" || state.status === "running") {
        setJob({ id: job_id, status: state.status });
        await new Promise((resolve) => setTimeout(resolve, 2000));
        state = await request(path, signal);
      }
      if (state.status === "failed")
        throw Error(state.error || "Скрапер не смог обработать страницу");
      if (state.status !== "done") throw Error("Неизвестный статус задания");
      const result = await request(path + "/result", signal);
      if (!Array.isArray(result.quotes) || !result.quotes.length)
        throw Error("API вернул пустой результат");
      setJob({ id: job_id, status: "done", quotes: result.quotes });
    } catch (e) {
      let message = e.message;
      if (signal.aborted)
        message = "Время ожидания истекло. Попробуйте ещё раз.";
      else if (e instanceof TypeError)
        message = "Нет связи с сервером. Проверьте подключение.";
      setJob((current) => ({
        id: current.id,
        status: "failed",
        error: message,
      }));
    }
  }

  return (
    <>
      <header>
        <strong>Черемша.EXE</strong>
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
              name="url"
              type="url"
              required
              disabled={busy}
              defaultValue="https://quotes.toscrape.com/scroll"
            />
            <small>
              На quotes.toscrape.com путь /scroll собирает все цитаты, а
              /page/2/ — только вторую страницу.
            </small>
            <button disabled={busy}>
              {busy ? "Выполняется…" : error ? "Повторить" : "Собрать цитаты"}
            </button>
          </form>
          <section aria-live="polite" className={status}>
            <b>{labels[status]}</b> {id && <code>{status}</code>}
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
          {!quotes.length && (
            <p className="empty">
              {busy
                ? "Цитаты появятся автоматически."
                : error
                  ? "Не удалось получить цитаты."
                  : "Нажмите «Собрать цитаты», чтобы увидеть результат."}
            </p>
          )}
          {quotes.map((q, i) => (
            <figure key={i}>
              <blockquote>{q.text}</blockquote>
              <figcaption>{q.author}</figcaption>
              <footer>{q.tags.map((t) => "#" + t).join(" ")}</footer>
            </figure>
          ))}
        </article>
      </main>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
