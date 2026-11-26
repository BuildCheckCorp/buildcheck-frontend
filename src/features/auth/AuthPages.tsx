import { useId, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";

import { errorMessage } from "../../api/client";
import { api } from "../../api/endpoints";
import { useAuth } from "../../auth/AuthContext";
import { useDraft } from "../../draft/draftStore";
import { formatDate } from "../../lib/format";
import { useDocumentTitle } from "../../lib/hooks";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Spinner } from "../../ui/States";
import { showToast } from "../../ui/toast";
import "./auth.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

function useReturnTo(): string {
  const location = useLocation();
  const from = (location.state as { from?: unknown } | null)?.from;
  return typeof from === "string" && from.startsWith("/") ? from : "/";
}

function DraftNote() {
  const draft = useDraft();
  if (draft.items.length === 0) return null;
  return (
    <p className="alert auth-note">
      <Icon name="info" />
      <span>Ваша конфигурация сохранена на этом устройстве и будет ждать вас после входа.</span>
    </p>
  );
}

export function LoginPage() {
  useDocumentTitle("Вход");
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = useReturnTo();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user && !busy) return <Navigate to={returnTo} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("Введите электронную почту и пароль.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate(returnTo, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="page-narrow">
      <form className="panel auth" onSubmit={submit} noValidate aria-labelledby="login-title">
        <h1 id="login-title">Вход</h1>
        <DraftNote />
        {error ? (
          <p className="alert alert-err" role="alert" data-testid="login-error">
            <Icon name="error" />
            <span>{error}</span>
          </p>
        ) : null}
        <div className="field">
          <label htmlFor="login-email">Электронная почта</label>
          <input
            id="login-email"
            className="input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            data-testid="login-email"
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="login-password">Пароль</label>
          <input
            id="login-password"
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            data-testid="login-password"
          />
        </div>
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy} data-testid="login-submit">
          {busy ? <Spinner label="Входим" /> : null}
          Войти
        </button>
        <p className="muted">
          Нет аккаунта?{" "}
          <Link to="/register" state={location.state}>
            Зарегистрироваться
          </Link>
        </p>
      </form>
    </div>
  );
}

export function RegisterPage() {
  useDocumentTitle("Регистрация");
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = useReturnTo();
  const consentErrorId = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; consent?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  if (user && !busy) return <Navigate to={returnTo} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) next.email = "Укажите адрес электронной почты, например name@example.ru.";
    if (password.length < MIN_PASSWORD) next.password = `Пароль должен быть не короче ${MIN_PASSWORD} символов.`;
    if (!consent) next.consent = "Без согласия на обработку персональных данных зарегистрироваться нельзя.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    try {
      await register(email.trim(), password, consent);
      showToast("Аккаунт создан", "ok");
      navigate(returnTo, { replace: true });
    } catch (err) {
      setErrors({ form: errorMessage(err) });
      setBusy(false);
    }
  }

  return (
    <div className="page-narrow">
      <form className="panel auth" onSubmit={submit} noValidate aria-labelledby="register-title">
        <h1 id="register-title">Регистрация</h1>
        <p className="muted">Аккаунт нужен, чтобы сохранять сборки и делиться ими. Проверять совместимость можно и без него.</p>
        <DraftNote />
        {errors.form ? (
          <p className="alert alert-err" role="alert" data-testid="register-error">
            <Icon name="error" />
            <span>{errors.form}</span>
          </p>
        ) : null}
        <div className="field">
          <label htmlFor="register-email">Электронная почта</label>
          <input
            id="register-email"
            className="input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? "register-email-error" : undefined}
            data-testid="register-email"
            autoFocus
          />
          {errors.email ? (
            <span className="field-error" id="register-email-error" role="alert">
              {errors.email}
            </span>
          ) : null}
        </div>
        <div className="field">
          <label htmlFor="register-password">Пароль</label>
          <input
            id="register-password"
            className="input"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby="register-password-hint"
            data-testid="register-password"
          />
          <span className={errors.password ? "field-error" : "field-hint"} id="register-password-hint" role={errors.password ? "alert" : undefined}>
            {errors.password ?? `Не короче ${MIN_PASSWORD} символов.`}
          </span>
        </div>
        <div className="field">
          <label className="check">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                setConsent(e.target.checked);
                if (e.target.checked) setErrors((prev) => ({ ...prev, consent: undefined }));
              }}
              aria-invalid={errors.consent ? true : undefined}
              aria-describedby={errors.consent ? consentErrorId : undefined}
              data-testid="register-consent"
            />
            <span>
              Согласен с{" "}
              <Link to="/privacy" target="_blank" rel="noopener">
                политикой обработки персональных данных
              </Link>
            </span>
          </label>
          {errors.consent ? (
            <span className="field-error" id={consentErrorId} role="alert" data-testid="register-consent-error">
              {errors.consent}
            </span>
          ) : null}
        </div>
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy} data-testid="register-submit">
          {busy ? <Spinner label="Создаём аккаунт" /> : null}
          Зарегистрироваться
        </button>
        <p className="muted">
          Уже есть аккаунт?{" "}
          <Link to="/login" state={location.state}>
            Войти
          </Link>
        </p>
      </form>
    </div>
  );
}

export function ProfilePage() {
  useDocumentTitle("Профиль");
  const { user, logout, dropSession } = useAuth();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  async function deleteAccount(event: FormEvent) {
    event.preventDefault();
    if (!password) {
      setError("Введите пароль, чтобы подтвердить удаление.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount({ password });
      dropSession();
      showToast("Аккаунт и все его данные удалены", "ok");
      // After the route guard has reacted to the lost session: land on the
      // configurator, not on the login form.
      setTimeout(() => navigate("/", { replace: true }), 0);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="page-text">
      <h1>Профиль</h1>
      <section className="panel profile" aria-label="Данные аккаунта">
        <dl className="profile-dl">
          <div>
            <dt>Электронная почта</dt>
            <dd data-testid="profile-email">{user.email}</dd>
          </div>
          <div>
            <dt>Роль</dt>
            <dd>{user.role === "admin" ? "Администратор" : "Пользователь"}</dd>
          </div>
          <div>
            <dt>Дата регистрации</dt>
            <dd>{formatDate(user.created_at)}</dd>
          </div>
        </dl>
        <div className="row">
          <Link to="/builds" className="btn">
            Мои сборки
          </Link>
          <button
            type="button"
            className="btn"
            data-testid="profile-logout"
            onClick={() => void logout().then(() => navigate("/"))}
          >
            Выйти из аккаунта
          </button>
        </div>
      </section>

      <section className="panel profile profile-danger" aria-labelledby="delete-title">
        <h2 id="delete-title">Удаление аккаунта</h2>
        <p className="muted">
          Вместе с аккаунтом безвозвратно удаляются все сохранённые сборки, а публичные ссылки на них перестают
          работать. Это право закреплено в <Link to="/privacy">политике обработки персональных данных</Link>.
        </p>
        <div>
          <button type="button" className="btn btn-danger" onClick={() => setDeleting(true)} data-testid="delete-account">
            Удалить аккаунт
          </button>
        </div>
      </section>

      {deleting ? (
        <Dialog
          title="Удалить аккаунт?"
          onClose={() => {
            setDeleting(false);
            setPassword("");
            setError(null);
          }}
        >
          <form className="stack" onSubmit={deleteAccount} noValidate>
            <p>
              Будут удалены аккаунт <strong>{user.email}</strong>, все сохранённые сборки и публичные ссылки на них.
              Восстановить данные не получится.
            </p>
            {error ? (
              <p className="alert alert-err" role="alert">
                <Icon name="error" />
                <span>{error}</span>
              </p>
            ) : null}
            <div className="field">
              <label htmlFor="delete-password">Пароль от аккаунта</label>
              <input
                id="delete-password"
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                data-testid="delete-account-password"
                data-autofocus
              />
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setDeleting(false)}>
                Отмена
              </button>
              <button type="submit" className="btn btn-danger" disabled={busy} data-testid="delete-account-confirm">
                {busy ? <Spinner label="Удаляем" /> : null}
                Удалить навсегда
              </button>
            </div>
          </form>
        </Dialog>
      ) : null}
    </div>
  );
}
