import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Home,
  FileText,
  Scale,
  MessageSquare,
  Bell,
  User,
  LogOut,
  Settings,
  Menu,
  X,
  ClipboardCheck,
  BookCheck,
  CheckCheck,
} from 'lucide-react';
import { useLanguage } from '../context/useLanguage';
import { useAuth } from '../context/useAuth';
import { fetchApi } from '../utils/api';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  status: 'UNREAD' | 'READ';
  createdAt: string;
}

export const Layout: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { lang, setLang, t } = useLanguage();
  const { logout, user } = useAuth();
  const location = useLocation();

  const isTamil = lang === 'ta';

  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notificationError, setNotificationError] = useState('');

  const loadNotifications = async () => {
    setNotificationLoading(true);
    setNotificationError('');

    try {
      const data = await fetchApi('/notifications');

      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch (error: any) {
      setNotificationError(
        error.message ||
          (isTamil
            ? 'அறிவிப்புகளைப் பெற முடியவில்லை'
            : 'Unable to load notifications')
      );
    } finally {
      setNotificationLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      loadNotifications();
    }
  }, [user?.id]);

  const handleNotificationClick = async () => {
    const nextOpen = !notificationOpen;
    setNotificationOpen(nextOpen);

    if (nextOpen) {
      setProfileOpen(false);
      await loadNotifications();
    }
  };

  const markAsRead = async (id: string) => {
    try {
      await fetchApi(`/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
      });

      setNotifications((previous) =>
        previous.map((item) =>
          item.id === id ? { ...item, status: 'READ' } : item
        )
      );

      setUnreadCount((previous) => Math.max(0, previous - 1));
    } catch (error: any) {
      setNotificationError(
        error.message ||
          (isTamil
            ? 'அறிவிப்பைப் புதுப்பிக்க முடியவில்லை'
            : 'Unable to update notification')
      );
    }
  };

  const markAllAsRead = async () => {
    try {
      await fetchApi('/notifications/read-all', {
        method: 'PATCH',
      });

      setNotifications((previous) =>
        previous.map((item) => ({ ...item, status: 'READ' }))
      );

      setUnreadCount(0);
    } catch (error: any) {
      setNotificationError(
        error.message ||
          (isTamil
            ? 'அறிவிப்புகளைப் புதுப்பிக்க முடியவில்லை'
            : 'Unable to update notifications')
      );
    }
  };

  const isReviewer =
    !!user && ['PLV', 'LAWYER', 'SYS_ADMIN'].includes(user.role);

  const isLegalReviewer =
    !!user && user.role === 'LEGAL_REVIEWER';

  const isCitizenOrFamily =
    !!user && ['CITIZEN', 'FAMILY'].includes(user.role);

  const navItems = [
    { path: '/dashboard', icon: Home, label: 'nav.home' },

    ...(isCitizenOrFamily
      ? [{ path: '/register', icon: ClipboardCheck, label: 'Register Case' }]
      : []),

    { path: '/cases', icon: FileText, label: 'nav.cases' },
    { path: '/documents', icon: FileText, label: 'nav.documents' },
    { path: '/rights', icon: Scale, label: 'nav.rights' },
    { path: '/lawbot', icon: MessageSquare, label: 'nav.ai_assistant' },

    ...(isReviewer
      ? [{ path: '/review', icon: ClipboardCheck, label: 'Review' }]
      : []),

    ...(isLegalReviewer
      ? [{ path: '/legal-sources', icon: BookCheck, label: 'Legal Sources' }]
      : []),
  ];

  // Legal Reviewers must see Legal Sources in mobile bottom navigation.
  // Other roles retain the existing four-item mobile navigation.
  const mobileNavItems = isLegalReviewer
    ? navItems.filter((item) =>
        ['/dashboard', '/legal-sources'].includes(item.path)
      )
    : navItems.slice(0, 4);

  const closeMenus = () => {
    setProfileOpen(false);
    setMobileMenuOpen(false);
    setNotificationOpen(false);
  };

  return (
    <div className="flex flex-col min-h-screen bg-bg-base">

      {/* Header */}
      <header className="bg-primary text-white h-16 flex items-center justify-between px-4 sticky top-0 z-20 shadow-sm">
        <div className="font-bold text-lg flex items-center gap-2">
          <button
            className="sm:hidden mr-2"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle navigation"
          >
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>

          <Scale size={24} className="hidden sm:block" />
          {t('app.title')}
        </div>

        <div className="flex items-center gap-4 relative">

          {/* Language Switch */}
          <button
            onClick={() => setLang(lang === 'ta' ? 'en' : 'ta')}
            className="text-sm font-medium hover:bg-white/10 border border-white/30 px-2 py-1 rounded transition-colors"
          >
            {lang === 'ta' ? 'English' : 'தமிழ்'}
          </button>

          {/* Notifications */}
          <div className="relative">
            <button
              onClick={handleNotificationClick}
              className="hover:bg-white/10 p-1 rounded transition-colors relative"
              aria-label={isTamil ? 'அறிவிப்புகள்' : 'Notifications'}
              aria-expanded={notificationOpen}
            >
              <Bell size={20} />

              {unreadCount > 0 && (
                <span className="absolute -top-2 -right-2 min-w-4 h-4 px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {notificationOpen && (
              <div className="absolute right-0 mt-3 w-[min(90vw,360px)] bg-white text-text-primary rounded-lg shadow-xl border border-gray-200 z-50 overflow-hidden">

                <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
                  <h3 className="font-semibold">
                    {isTamil ? 'அறிவிப்புகள்' : 'Notifications'}
                  </h3>

                  {unreadCount > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="text-xs text-primary hover:underline flex items-center gap-1"
                    >
                      <CheckCheck size={14} />
                      {isTamil ? 'அனைத்தையும் படித்ததாகக் குறி' : 'Mark all read'}
                    </button>
                  )}
                </div>

                {notificationError && (
                  <p className="p-3 text-sm text-error-text">
                    {notificationError}
                  </p>
                )}

                {notificationLoading ? (
                  <div className="p-6 text-center text-sm text-text-secondary">
                    {isTamil ? 'ஏற்றுகிறது...' : 'Loading notifications...'}
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="p-6 text-center text-sm text-text-secondary">
                    <Bell size={28} className="mx-auto mb-2 opacity-40" />
                    {isTamil
                      ? 'அறிவிப்புகள் எதுவும் இல்லை'
                      : 'No notifications yet'}
                  </div>
                ) : (
                  <div className="max-h-80 overflow-y-auto">
                    {notifications.map((item) => (
                      <div
                        key={item.id}
                        className={`px-4 py-3 border-b border-gray-100 ${
                          item.status === 'UNREAD' ? 'bg-blue-50' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {item.status === 'UNREAD' && (
                            <span className="w-2 h-2 mt-1.5 rounded-full bg-blue-600 shrink-0" />
                          )}

                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold">
                              {item.title}
                            </p>

                            <p className="text-sm text-text-secondary mt-1 break-words">
                              {item.message}
                            </p>

                            <p className="text-xs text-text-muted mt-2">
                              {new Date(item.createdAt).toLocaleString(
                                isTamil ? 'ta-IN' : 'en-IN'
                              )}
                            </p>

                            {item.status === 'UNREAD' && (
                              <button
                                onClick={() => markAsRead(item.id)}
                                className="text-xs text-primary font-medium mt-2 hover:underline"
                              >
                                {isTamil ? 'படித்ததாகக் குறி' : 'Mark as read'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Profile Menu */}
          <div className="relative">
            <button
              onClick={() => {
                setProfileOpen(!profileOpen);
                setNotificationOpen(false);
              }}
              className="hover:bg-white/10 p-1 rounded transition-colors flex items-center gap-2"
              aria-label="Profile menu"
            >
              <User size={20} />
              <span className="hidden sm:inline text-sm font-medium">
                {user?.phoneNumber}
              </span>
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-48 bg-white rounded-md shadow-lg py-1 text-text-primary border border-gray-200">
                <div className="px-4 py-2 border-b border-gray-100 text-sm text-text-secondary truncate">
                  Logged in as
                  <br />
                  <strong className="text-text-primary">
                    {user?.phoneNumber}
                  </strong>
                </div>

                <Link
                  to="/profile"
                  onClick={closeMenus}
                  className="block px-4 py-2 text-sm hover:bg-bg-muted flex items-center gap-2"
                >
                  <User size={16} />
                  {t('actions.profile') || 'Profile'}
                </Link>

                <Link
                  to="/settings"
                  onClick={closeMenus}
                  className="block px-4 py-2 text-sm hover:bg-bg-muted flex items-center gap-2"
                >
                  <Settings size={16} />
                  {t('actions.settings') || 'Settings'}
                </Link>

                <button
                  onClick={() => {
                    closeMenus();
                    logout();
                  }}
                  className="w-full text-left px-4 py-2 text-sm text-error-text hover:bg-red-50 flex items-center gap-2"
                >
                  <LogOut size={16} />
                  {t('actions.logout') || 'Logout'}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="flex flex-1 relative overflow-hidden">

        {/* Desktop Sidebar */}
        <aside className="hidden sm:flex w-64 flex-col bg-white border-r border-gray-200 overflow-y-auto">
          <nav className="flex-1 p-4 flex flex-col gap-2">
            {navItems.map((item) => {
              const isActive = location.pathname.startsWith(item.path);

              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex items-center gap-3 p-3 rounded-md transition-colors ${
                    isActive
                      ? 'bg-primary/10 text-primary font-medium'
                      : 'text-text-secondary hover:bg-bg-muted hover:text-primary'
                  }`}
                >
                  <item.icon
                    size={20}
                    className={isActive ? 'text-primary' : ''}
                  />
                  {t(item.label)}
                </Link>
              );
            })}
          </nav>
        </aside>

        {/* Mobile Sidebar Overlay */}
        {mobileMenuOpen && (
          <div className="sm:hidden absolute inset-0 z-10 flex">
            <aside className="w-64 bg-white border-r border-gray-200 h-full overflow-y-auto shadow-xl">
              <nav className="p-4 flex flex-col gap-2">
                {navItems.map((item) => {
                  const isActive = location.pathname.startsWith(item.path);

                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={closeMenus}
                      className={`flex items-center gap-3 p-3 rounded-md transition-colors ${
                        isActive
                          ? 'bg-primary/10 text-primary font-medium'
                          : 'text-text-secondary hover:bg-bg-muted hover:text-primary'
                      }`}
                    >
                      <item.icon
                        size={20}
                        className={isActive ? 'text-primary' : ''}
                      />
                      {t(item.label)}
                    </Link>
                  );
                })}
              </nav>
            </aside>

            <div
              className="flex-1 bg-black/20"
              onClick={closeMenus}
            ></div>
          </div>
        )}

        {/* Main Content Area */}
        <main
          className="flex-1 overflow-y-auto pb-16 sm:pb-0"
          onClick={() => {
            if (profileOpen) setProfileOpen(false);
          }}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="sm:hidden fixed bottom-0 w-full bg-white border-t border-gray-200 flex items-center justify-around h-16 pb-safe z-20 shadow-[0_-1px_3px_rgba(0,0,0,0.05)]">
        {mobileNavItems.map((item) => {
          const isActive = location.pathname.startsWith(item.path);

          return (
            <Link
              key={item.path}
              to={item.path}
              className={`flex flex-col items-center justify-center w-full h-full transition-colors ${
                isActive
                  ? 'text-primary'
                  : 'text-text-muted hover:text-primary'
              }`}
            >
              <item.icon
                size={20}
                className={isActive ? 'text-primary' : ''}
              />
              <span className="text-[10px] mt-1 font-medium truncate max-w-[80%]">
                {t(item.label)}
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};