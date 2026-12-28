import { icon } from "./icons.jsx";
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
  const source = "https://quotes.toscrape.com/";
  const [url, setUrl] = useState(source + "scroll");
  const [job, setJob] = useState({ status: "idle" });
  const { status, id, error, quotes = [] } = job;
  const busy = ["sending", "queued", "running"].includes(status);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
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

  const repo =
    "https://github.com/StefanWoolf/quotes-scraper/tree/feat/cloud-async-service";

  return (
    <>
      <header id="top">
        <h1>
          Черемша<span>.EXE</span>
        </h1>
        <div>Сборник цитат из сети</div>
      </header>
      <nav>
        <a href="#url">Сбор цитат</a>
        <a href="#result">Результаты</a>
        <a href="#help">Справка</a>
        <a href={repo} target="_blank" rel="noreferrer">
          GitHub ↗
        </a>
      </nav>
      <main>
        <form onSubmit={submit}>
          <h2>Сбор цитат</h2>
          <div className="fields">
            <label htmlFor="url">Адрес страницы</label>
            <input
              id="url"
              type="url"
              required
              disabled={busy}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <button disabled={busy}>
              {busy ? "Выполняется…" : error ? "Повторить" : "Собрать цитаты"}
            </button>
          </div>
          <div className={status} aria-live="polite">
            Статус: <b>{labels[status]}</b>{" "}
            {id && (
              <span>
                ({status}) · ID: {id}
              </span>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
        </form>
        <article id="result">
          <h2>
            Результаты <span>Цитат: {quotes.length}</span>
          </h2>
          {!quotes.length && (
            <div className="empty">
              {busy ? <progress aria-label="Обработка" /> : icon("folder")}
              <b>
                {busy
                  ? labels[status]
                  : error
                    ? "Не удалось собрать цитаты"
                    : "Пока здесь пусто"}
              </b>
              {busy
                ? "Страница обновится автоматически."
                : error
                  ? "Проверьте адрес и повторите запрос."
                  : "Укажите адрес и нажмите «Собрать цитаты»."}
            </div>
          )}
          {quotes.map((q, i) => (
            <figure key={i}>
              <figcaption>
                № {i + 1} · {q.author}
              </figcaption>
              <blockquote>{q.text}</blockquote>
              <small>{q.tags.map((t) => "#" + t).join(" ")}</small>
            </figure>
          ))}
        </article>
        <aside>
          <section>
            <h2>Быстрый выбор</h2>
            {["scroll", "page/1/", "page/2/", "page/3/"].map((path, i) => (
              <button
                type="button"
                disabled={busy}
                key={path}
                aria-pressed={url === source + path}
                onClick={() => setUrl(source + path)}
              >
                {i ? "Страница " + i : "Все цитаты"}
              </button>
            ))}
          </section>
          <section id="help">
            <h2>Справка</h2>
            <p>
              {icon("help")}Сервис собирает цитаты с сайта{" "}
              <a href={source} target="_blank" rel="noreferrer">
                quotes.toscrape.com
              </a>
              .
            </p>
            <p>Выберите страницу или укажите свой адрес с этого сайта.</p>
            <p>Результаты появятся автоматически.</p>
          </section>
        </aside>
      </main>
      <footer>
        <span>© Черемша.EXE</span>
        <a href="#top">Наверх ↑</a>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
