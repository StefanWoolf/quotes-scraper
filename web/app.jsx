import { icon } from "./icons.jsx";
import { useState, useEffect, useRef } from "react";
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
  const [hidden, hide] = useState(false);
  const [full, maximize] = useState(false);
  const [clock, tick] = useState(new Date());
  const help = useRef(null);
  const form = useRef(null);
  useEffect(() => {
    const timer = setInterval(() => tick(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);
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

  const repo =
    "https://github.com/StefanWoolf/quotes-scraper/tree/feat/cloud-async-service";
  const links = (
    <>
      <button onClick={() => hide(false)}>{icon("pc")}Черемша.EXE</button>
      <a href={repo} target="_blank" rel="noreferrer">
        {icon("folder")}GitHub
      </a>
      <button onClick={() => help.current.showModal()}>
        {icon("help")}Справка
      </button>
    </>
  );
  return (
    <>
      <div className="desktop shortcuts">{links}</div>
      <main hidden={hidden} className={full ? "full" : ""}>
        <header>
          <strong>Черемша.EXE</strong>
          <button title="Свернуть" onClick={() => hide(true)}>
            _
          </button>
          <button
            title={full ? "Восстановить" : "Развернуть"}
            onClick={() => maximize(!full)}
          >
            {full ? "❐" : "□"}
          </button>
          <button
            title="Закрыть"
            onClick={() => {
              if (!busy) {
                form.current.reset();
                setJob({ status: "idle" });
              }
              hide(true);
            }}
          >
            ×
          </button>
        </header>
        <nav>
          <button
            onClick={() => {
              form.current.elements.url.focus();
              form.current.elements.url.select();
            }}
            disabled={busy}
          >
            <u>А</u>дрес
          </button>
          <a href={repo} target="_blank" rel="noreferrer">
            <u>G</u>itHub
          </a>
          <button onClick={() => help.current.showModal()}>
            <u>С</u>правка
          </button>
        </nav>
        <form onSubmit={submit} ref={form}>
          <label htmlFor="url">Адрес страницы</label>
          <input
            id="url"
            name="url"
            type="url"
            required
            disabled={busy}
            defaultValue="https://quotes.toscrape.com/scroll"
          />
          <button disabled={busy}>
            {busy ? "Выполняется…" : error ? "Повторить" : "Собрать цитаты"}
          </button>
        </form>
        <article key={id || status}>
          <h2>
            <span>№</span>
            <span>Цитата</span>
            <span>Автор</span>
          </h2>
          {!quotes.length && (
            <div className="empty">
              {busy ? (
                <progress aria-label="Обработка" />
              ) : (
                icon(error ? "help" : "folder")
              )}
              <b>
                {busy
                  ? labels[status]
                  : error
                    ? "Ошибка сбора"
                    : "Папка цитат пуста"}
              </b>
              {error ? (
                <span role="alert">{error}</span>
              ) : busy ? (
                "Результат появится автоматически."
              ) : (
                "Укажите адрес и нажмите «Собрать цитаты»."
              )}
            </div>
          )}
          {quotes.map((q, i) => (
            <figure key={i}>
              <span>{i + 1}</span>
              <div>
                <blockquote>{q.text}</blockquote>
                <footer>{q.tags.map((t) => "#" + t).join(" ")}</footer>
              </div>
              <figcaption>{q.author}</figcaption>
            </figure>
          ))}
        </article>
        <section aria-live="polite" className={status}>
          <span>
            {labels[status]} {id && "· " + status}
          </span>
          {id && <code>ID: {id}</code>}
          <span>Цитат: {quotes.length}</span>
        </section>
      </main>
      <div className="bar">
        <button popoverTarget="start">{icon("pc")}Пуск</button>
        <button
          className={hidden ? "" : "pressed"}
          onClick={() => hide(!hidden)}
        >
          Черемша.EXE
        </button>
        <time>
          {clock.toLocaleTimeString("ru-RU", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </time>
      </div>
      <div
        id="start"
        className="shortcuts"
        popover="auto"
        onClick={(e) => e.currentTarget.hidePopover()}
      >
        {links}
      </div>
      <dialog ref={help}>
        <header>
          <strong>Справка — Черемша.EXE</strong>
          <button title="Закрыть" onClick={() => help.current.close()}>
            ×
          </button>
        </header>
        <p>
          Введите адрес страницы на quotes.toscrape.com и нажмите «Собрать
          цитаты».
        </p>
        <p>
          Путь /scroll собирает все цитаты, а /page/2/ — только вторую страницу.
        </p>
        <p>Окно можно свернуть. Сбор продолжится, пока открыта вкладка.</p>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
