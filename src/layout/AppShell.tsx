import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";

import { api } from "../api/endpoints";
import { useAuth } from "../auth/AuthContext";
import { useActiveContext, useDraft } from "../draft/draftStore";
import { setTheme, useTheme } from "../lib/hooks";
import { Icon } from "../ui/Icon";
import { ErrorState, Spinner } from "../ui/States";
import { showToast } from "../ui/toast";
import "./shell.css";

function Logo() {
  return (
    <Link to="/" className="logo" aria-label="BuildCheck, на главную">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" focusable="false">
        <path d="M11 1v5M11 16v5M1 11h5M16 11h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="11" cy="11" r="5" fill="none" stroke="var(--accent)" strokeWidth="3" />
      </svg>
      <span>BuildCheck</span>
    </Link>
  );
}

function ThemeToggle() {
  const theme = useTheme();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Включить светлую тему" : "Включить тёмную тему"}
      title={dark ? "Светлая тема" : "Тёмная тема"}
      data-testid="theme-toggle"
    >
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  // Opened from the keyboard: move focus to the first item (menu button pattern).
  const [focusFirst, setFocusFirst] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuItems = () => Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  useEffect(() => {
    if (open && focusFirst) menuItems()[0]?.focus();
  }, [open, focusFirst]);

  function openMenu(fromKeyboard: boolean) {
    setFocusFirst(fromKeyboard);
    setOpen(true);
  }

  function onMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") openMenu(true);
      return;
    }
    const items = menuItems();
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    const last = items.length - 1;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? last
          : event.key === "ArrowDown"
            ? (index + 1) % items.length
            : index <= 0
              ? last
              : index - 1;
    items[next]?.focus();
  }
  const desktop = window.buildcheckDesktop;
  const location = useLocation();
  // Keep the "return to" target when switching between the login and register pages.
  const authState: unknown = location.pathname === "/login" || location.pathname === "/register" ? location.state : undefined;

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        ref.current?.querySelector<HTMLElement>("button")?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) {
    return (
      <div className="row">
        {desktop?.isDesktop ? (
          <button type="button" className="btn btn-ghost" onClick={() => desktop.openSettings?.()}>
            <Icon name="settings" />
            Настройки подключения
          </button>
        ) : null}
        <Link to="/login" state={authState} className="btn" data-testid="nav-login">
          Войти
        </Link>
        <Link to="/register" state={authState} className="btn btn-primary" data-testid="nav-register">
          Регистрация
        </Link>
      </div>
    );
  }

  return (
    <div
      className="user-menu"
      ref={ref}
      onKeyDown={onMenuKeyDown}
      onBlur={(event) => {
        // Tab out of the menu closes it
        if (open && !ref.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        type="button"
        className="btn btn-ghost"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => (open ? setOpen(false) : openMenu(event.detail === 0))}
        data-testid="user-menu"
      >
        <Icon name="user" />
        <span className="user-menu-email">{user.email}</span>
        <Icon name="chevron" size={14} />
      </button>
      {open ? (
        <div className="menu" role="menu" aria-label="Аккаунт">
          <Link to="/profile" role="menuitem" className="menu-item" onClick={() => setOpen(false)}>
            <Icon name="user" />
            Профиль
          </Link>
          {desktop?.isDesktop ? (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setOpen(false);
                desktop.openSettings?.();
              }}
              data-testid="desktop-settings"
            >
              <Icon name="settings" />
              Настройки подключения
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            data-testid="logout"
            onClick={() => {
              setOpen(false);
              void logout().then(() => {
                showToast("Вы вышли из аккаунта", "info");
                navigate("/");
                // the menu is gone with the account; keep keyboard focus on the page
                window.setTimeout(() => {
                  if (document.activeElement === document.body) document.getElementById("main")?.focus({ preventScroll: true });
                }, 0);
              });
            }}
          >
            <Icon name="close" />
            Выйти
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Header() {
  const { user } = useAuth();
  const draft = useDraft();
  const { pathname } = useLocation();
  const linkClass = (active: boolean) => `nav-link${active ? " nav-link-active" : ""}`;
  const navClass = ({ isActive }: { isActive: boolean }) => linkClass(isActive);
  // /builds/:id is the configurator editing a saved build, not the builds list.
  const editingBuild = /^\/builds\/[^/]+/.test(pathname);
  const partsCount = draft.items.length;
  // The link leads to whatever this tab is configuring: the new build or a saved one.
  const context = useActiveContext();
  const configuratorPath = context === "new" ? "/" : `/builds/${context.slice("build:".length)}`;
  return (
    <header className="header">
      <div className="header-inner">
        <Logo />
        <nav className="nav" aria-label="Основная навигация">
          <Link
            to={configuratorPath}
            className={linkClass(pathname === "/" || editingBuild)}
            aria-current={pathname === "/" || editingBuild ? "page" : undefined}
            data-testid="nav-configurator"
          >
            Конфигуратор
            {partsCount > 0 ? (
              <span className="nav-count" aria-label={`деталей в сборке: ${partsCount}`}>
                {partsCount}
              </span>
            ) : null}
          </Link>
          <NavLink to="/catalog" className={navClass} data-testid="nav-catalog">
            Каталог
          </NavLink>
          <NavLink to="/builds" end className={navClass} data-testid="nav-builds">
            Мои сборки
          </NavLink>
          {user?.role === "admin" ? (
            <NavLink to="/admin" className={navClass} data-testid="nav-admin">
              Управление
            </NavLink>
          ) : null}
        </nav>
        <div className="header-right">
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}

function ApiDown({ onRetry, checking }: { onRetry: () => void; checking: boolean }) {
  const desktop = window.buildcheckDesktop;
  return (
    <div className="page">
      <div className="panel">
        <ErrorState title="Сервер BuildCheck недоступен" onRetry={checking ? undefined : onRetry}>
          <p>
            Не получается связаться с сервером. Проверьте подключение к сети
            {desktop?.isDesktop ? " и адрес сервера в настройках подключения" : ""}. Собранная конфигурация сохранена
            на этом устройстве и никуда не пропадёт.
          </p>
          {checking ? <Spinner label="Проверяем подключение" /> : null}
          {desktop?.isDesktop ? (
            <button type="button" className="btn" onClick={() => desktop.openSettings?.()}>
              <Icon name="settings" />
              Настройки подключения
            </button>
          ) : null}
        </ErrorState>
      </div>
    </div>
  );
}

export function AppShell() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => api.health(signal),
    retry: 1,
    staleTime: 60_000,
    refetchInterval: (query) => (query.state.status === "error" ? 15_000 : false),
  });
  const location = useLocation();

  const firstRender = useRef(true);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // After a navigation the element that had focus (a form, a dialog button)
    // is often gone; start keyboard users at the page content, not at <body>.
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      if (!active || active === document.body) document.getElementById("main")?.focus({ preventScroll: true });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  const down = health.isError;
  return (
    <>
      <a href="#main" className="skip-link">
        К содержимому
      </a>
      <Header />
      <main id="main" tabIndex={-1}>
        {down && location.pathname !== "/privacy" ? (
          <ApiDown onRetry={() => void health.refetch()} checking={health.isFetching} />
        ) : (
          <Outlet />
        )}
      </main>
      <footer className="footer">
        <span>BuildCheck: проверка совместимости и сравнение цен на комплектующие</span>
        <Link to="/privacy">Политика обработки персональных данных</Link>
      </footer>
    </>
  );
}

function SessionLoading() {
  return (
    <div className="page">
      <div className="state">
        <Spinner />
      </div>
    </div>
  );
}

export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <SessionLoading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

export function RequireAdmin() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <SessionLoading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.role !== "admin") {
    return (
      <div className="page">
        <div className="panel">
          <ErrorState title="Раздел доступен только администраторам">
            <Link to="/" className="btn">
              В конфигуратор
            </Link>
          </ErrorState>
        </div>
      </div>
    );
  }
  return <Outlet />;
}
