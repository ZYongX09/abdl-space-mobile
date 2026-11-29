import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { Routes, Route, useLocation, useNavigationType, useSearchParams, Navigate } from 'react-router-dom'
import { NsfwProvider } from './contexts/NsfwContext'
import { initNBWSessionInvalidation } from './utils/nbwOAuth'
import { initNBWEndpointDiscovery } from './utils/nbwEndpoints.js'
import { rememberScroll, restoreScroll } from './utils/navigationState'
import { MobileHeaderProvider, useMobileHeaderActions } from './contexts/MobileHeaderContext'
import MobileHeader from './components/MobileHeader'
import MobileBottomNav from './components/MobileBottomNav'
import ToastPopup from './components/ToastPopup'
import ErrorBoundary from './components/ErrorBoundary'
import RedirectNotice from './components/RedirectNotice'
import AppDownloadBanner from './components/AppDownloadBanner'
import AdBlockNotice from './components/AdBlockNotice'
import PushPrompt from './components/PushPrompt'
import { useExternalLinkInterceptor } from './hooks/useExternalLinkInterceptor'
import AdminRoutes, { ADMIN_ROUTE_TITLES, isAdminPath } from './AdminRoutes.jsx'
import MerchantHost from './MerchantHost.jsx'
import { useAuth } from './contexts/AuthContext'
import SiteUnavailablePage from './components/SiteUnavailablePage.jsx'
import ContentAccessNotice, { useContentAccessGate } from './components/ContentAccessNotice.jsx'
import { getSiteAccess, isClosedFor, isRegistrationPath, isStaticPage } from './siteAccess.js'

// 路由级懒加载
const ForumFeed = lazy(() => import('./pages/ForumFeed'))
const PostDetail = lazy(() => import('./pages/PostDetail'))
const Home = lazy(() => import('./pages/Home'))
const DiaperDetail = lazy(() => import('./pages/DiaperDetail'))
const Rankings = lazy(() => import('./pages/Rankings'))
const ComparePage = lazy(() => import('./pages/ComparePage'))
const Recommendations = lazy(() => import('./pages/Recommendations'))
const TermWiki = lazy(() => import('./pages/TermWiki'))
const DiaperWiki = lazy(() => import('./pages/DiaperWiki'))
const DiaperWikiList = lazy(() => import('./pages/DiaperWikiList'))
const About = lazy(() => import('./pages/About'))
const CookiePolicy = lazy(() => import('./pages/CookiePolicy'))
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'))
const MinorProtection = lazy(() => import('./pages/MinorProtection'))
const TermsOfService = lazy(() => import('./pages/TermsOfService'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const NBWCallback = lazy(() => import('./pages/NBWCallback'))
const Profile = lazy(() => import('./pages/Profile'))
const Settings = lazy(() => import('./pages/Settings'))
const SponsorCenter = lazy(() => import('./sponsors/SponsorCenter'))
const MessagesPage = lazy(() => import('./pages/MessagesPage'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const BetaRegister = lazy(() => import('./pages/BetaRegister'))
const AccountPrivacy = lazy(() => import('./pages/AccountPrivacy'))
const CertificateVerify = lazy(() => import('./pages/CertificateVerify.jsx'))
const BabyVerificationStatus = lazy(() => import('./pages/BabyVerificationStatus.jsx'))
const HomeV3 = lazy(() => import('./pages/HomeV3'))
const PointsPage = lazy(() => import('./pages/PointsPage'))
const InvitePage = lazy(() => import('./pages/InvitePage'))
const ExternalLink = lazy(() => import('./pages/ExternalLink'))
const CreatePost = lazy(() => import('./pages/CreatePost'))
const MerchantCenter = lazy(() => import('./pages/MerchantCenter'))
const BugDashboard = lazy(() => import('./pages/BugDashboard'))
const AppDownload = lazy(() => import('./pages/AppDownload'))

function Loading() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="spinner" />
    </div>
  )
}

// 测试里会用 renderToString 渲染路由，useLayoutEffect 在服务端渲染会告警；这里退化到 useEffect。
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

const ROUTE_TITLES = {
  '/': '广场',
  '/diapers': '纸尿裤',
  '/rankings': '排行榜',
  '/compare': '纸尿裤对比',
  '/recommend': 'AI 推荐',
  '/termwiki': '术语 Wiki',
  '/diaper-wiki': '裤裤百科',
  '/profile': '个人中心',
  '/login': '登录',
  '/register': '注册',
  '/beta-register': '创始成员计划',
  '/settings': '设置',
  '/sponsors': '赞助者中心',
  '/about': '关于',
  '/terms': '用户协议',
  '/privacy': '隐私政策',
  '/cookies': 'Cookie 政策',
  '/minor-protection': '未成年人保护说明',
  '/app': 'ABDL Space APP 下载',
  '/messages': '私信',
  '/notifications': '通知',
  ...ADMIN_ROUTE_TITLES,
  '/baby-verification': '宝宝认证',
  '/settings/baby-verification': '宝宝认证',
  '/create-post': '发帖',
  '/account': '账户与隐私',
  '/forgot-password': '找回密码',
  '/bugs': 'Bug 追踪面板',
  '/points': '积分',
  '/invite': '邀请码',
  '/external': '外部链接',
  '/merchant': '商家服务中心',
  '/homev3': '首页',
}

function getTitle(pathname) {
  if (ROUTE_TITLES[pathname]) return ROUTE_TITLES[pathname]
  if (isAdminPath(pathname)) return '管理后台'
  if (pathname.startsWith('/c/')) return '证书验真'
  if (pathname.startsWith('/diaper/')) return '纸尿裤详情'
  if (pathname.startsWith('/diaper-wiki/')) return '裤裤百科'
  if (pathname.startsWith('/forum/')) return '帖子详情'
  if (pathname.startsWith('/user/')) return '用户主页'
  if (pathname.startsWith('/profile/')) return '用户主页'
  return 'ABDL Space'
}

/** OAuth 授权页跳转到主站 */
function OAuthRedirect() {
  const [params] = useSearchParams();
  const qs = params.toString();
  const target = `https://abdl-space.top/oauth/authorize${qs ? '?' + qs : ''}`;
  window.location.replace(target);
  return null;
}

function MobileHeaderLayout() {
  const { pathname } = useLocation()
  const { headerVisible } = useMobileHeaderActions()
  if (!headerVisible) return null
  return <MobileHeader title={getTitle(pathname)} />
}

function AppMainContent({ children }) {
  const { headerVisible } = useMobileHeaderActions()
  return (
    <main className="app-main-content" style={headerVisible ? {} : { paddingTop: 0 }}>
      {children}
    </main>
  )
}

/**
 * 前进/首次进入回到顶部；返回（POP）时还原离开该页面时的滚动位置，
 * 否则从帖子详情返回列表会被弹回顶部。
 */
function ScrollRestoration() {
  const location = useLocation()
  const navType = useNavigationType()

  useIsomorphicLayoutEffect(() => {
    if (navType === 'POP') {
      restoreScroll(location.key)
      return
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname, location.key, navType])

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'
    const key = location.key
    let frame = 0
    const save = () => { frame = 0; rememberScroll(key) }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(save) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame) cancelAnimationFrame(frame)
      rememberScroll(key)
    }
  }, [location.key])

  return null
}

export default function App() {
  const { pathname, search } = useLocation()
  const { user, loading } = useAuth()
  const contentGate = useContentAccessGate(pathname)
  const isAppDownload = /^\/app\/?$/i.test(pathname)
  useExternalLinkInterceptor(!isAppDownload)

  useEffect(() => initNBWEndpointDiscovery(), [])
  useEffect(() => initNBWSessionInvalidation(), [])

  useEffect(() => {
    document.title = getTitle(isAppDownload ? '/app' : pathname) + ' — ABDL Space 移动版'
  }, [isAppDownload, pathname])

  const isAdmin = isAdminPath(pathname)
  const isMerchant = pathname === '/merchant' || pathname.startsWith('/merchant/')

  // 站点可访问性投影：关闭态只保留管理后台与登录入口；登录态未登录时先等会话恢复再判定。
  const access = getSiteAccess()
  if (isClosedFor(pathname)) return <SiteUnavailablePage message={access.message} />
  if (access.status !== 'ok' && isRegistrationPath(pathname)) {
    return <Navigate to="/login" replace state={{ notice: access.login_prompt || '当前暂不开放注册' }} />
  }
  if (access.status === 'login' && !isAdmin) {
    if (loading) return <Loading />
    if (!user && !isStaticPage(pathname)) {
      return <Navigate to="/login" replace state={{ from: `${pathname}${search}`, notice: access.login_prompt }} />
    }
  }

  // 组合策略取更严格者：必要入口不绕过既有全站关闭/登录策略。
  if (contentGate) return <ContentAccessNotice access={contentGate} />

  // 独立宿主；前台容器、推广浮层和底部导航不挂载。
  if (isAdmin) return <><AdminRoutes /><div className="ac-admin-theme"><ToastPopup /></div></>
  if (isMerchant) return <MerchantHost />
  if (isAppDownload) return (
    <>
      <ScrollRestoration />
      <ErrorBoundary>
        <Suspense fallback={<Loading />}><AppDownload /></Suspense>
      </ErrorBoundary>
    </>
  )

  const isCertificate = pathname.startsWith('/c/')
  return (
    <MobileHeaderProvider>
    {!isAdmin && !isCertificate && <RedirectNotice />}
    {!isAdmin && !isCertificate && <AppDownloadBanner />}
    {!isAdmin && !isCertificate && <AdBlockNotice />}
    <NsfwProvider>
    <div className="app-layout">
      <ScrollRestoration />
      {!isCertificate && <MobileHeaderLayout />}
      <AppMainContent>
        <div className={isCertificate ? '' : 'container mx-auto px-3 py-4 max-w-[720px]'}>
          <ErrorBoundary>
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route path="/" element={<ForumFeed />} />
                <Route path="/homev3" element={<HomeV3 />} />
                <Route path="/forum/:id" element={<PostDetail />} />
                <Route path="/diapers" element={<Home />} />
                <Route path="/diaper/:id" element={<DiaperDetail />} />
                <Route path="/rankings" element={<Rankings />} />
                <Route path="/compare" element={<ComparePage />} />
                <Route path="/recommend" element={<Recommendations />} />
                <Route path="/termwiki" element={<TermWiki />} />
                <Route path="/diaper-wiki" element={<DiaperWikiList />} />
                <Route path="/diaper-wiki/:id" element={<DiaperWiki />} />
                <Route path="/about" element={<About />} />
                <Route path="/cookies" element={<CookiePolicy />} />
                <Route path="/privacy" element={<PrivacyPolicy />} />
                <Route path="/minor-protection" element={<MinorProtection />} />
                <Route path="/terms" element={<TermsOfService />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/beta-register" element={<BetaRegister />} />
                <Route path="/auth/nbw/callback" element={<NBWCallback />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/profile/:id" element={<Profile />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/sponsors" element={<SponsorCenter />} />
                <Route path="/user/:id" element={<Profile />} />
                <Route path="/messages" element={<MessagesPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/baby-verification" element={<BabyVerificationStatus />} />
                <Route path="/settings/baby-verification" element={<BabyVerificationStatus />} />
                <Route path="/c/:token" element={<CertificateVerify />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/account" element={<AccountPrivacy />} />
                <Route path="/external" element={<ExternalLink />} />
                <Route path="/merchant" element={<MerchantCenter />} />
                <Route path="/create-post" element={<CreatePost />} />
                <Route path="/bugs" element={<BugDashboard />} />
                <Route path="/points" element={<PointsPage />} />
                <Route path="/invite" element={<InvitePage />} />
                <Route path="/oauth/*" element={<OAuthRedirect />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </div>
        {!isCertificate && <footer className="text-center py-6 text-xs space-y-2" style={{ color: 'var(--text-muted)' }}>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <i className="fa-solid fa-baby" style={{ color: 'var(--primary)' }} />
            <span>ABDL Space 移动版 · © {new Date().getFullYear()}</span>
          </div>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <a href="/" style={{ color: 'var(--link-color)', textDecoration: 'none' }}>广场</a>
            <a href="/rankings" style={{ color: 'var(--link-color)', textDecoration: 'none' }}><i className="fa-solid fa-trophy mr-1" />排行榜</a>
            <a href="/settings" style={{ color: 'var(--link-color)', textDecoration: 'none' }}><i className="fa-solid fa-gear mr-1" />设置</a>
            <a href="/about" style={{ color: 'var(--link-color)', textDecoration: 'none' }}><i className="fa-solid fa-circle-info mr-1" />关于</a>
          </div>
        </footer>}
      </AppMainContent>
      {!isCertificate && <MobileBottomNav />}
      {!isCertificate && <ToastPopup />}
      {!isAdmin && !isCertificate && <PushPrompt />}
    </div>
    </NsfwProvider>
    </MobileHeaderProvider>
  )
}
