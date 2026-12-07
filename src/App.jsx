import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import ScoopCard from './components/ScoopCard'
import { LogOut, Plus, Users, Flame, MapPin, User, Loader2 } from 'lucide-react'

const LogScoopModal = lazy(() => import('./components/LogScoopModal'))
const EditCheckInModal = lazy(() => import('./components/EditCheckInModal'))
const FriendsModal = lazy(() => import('./components/FriendsModal'))
const ProfileView = lazy(() => import('./components/ProfileView'))
const NearbyParlorsView = lazy(() => import('./components/NearbyParlorsView'))
const ParlorDetailModal = lazy(() => import('./components/ParlorDetailModal'))

const FEED_PAGE_SIZE = 25

const CHECK_IN_SELECT = `
  *,
  profiles (username, display_name, avatar_url),
  flavors (
    name,
    base_style,
    maker_id,
    makers (id, name, address, type, city, country, lat, lng)
  ),
  reactions (id, user_id),
  comments (
    id,
    user_id,
    body,
    created_at,
    profiles (username)
  )
`

export default function App() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('feed') // 'feed' | 'nearby' | 'profile'
  const [viewedUserId, setViewedUserId] = useState(null)
  const [showLogModal, setShowLogModal] = useState(false)
  const [showFriendsModal, setShowFriendsModal] = useState(false)
  const [editingCheckIn, setEditingCheckIn] = useState(null)
  const [selectedCheckInForParlor, setSelectedCheckInForParlor] = useState(null)

  const [checkIns, setCheckIns] = useState([])
  const [loadingFeed, setLoadingFeed] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMoreCheckIns, setHasMoreCheckIns] = useState(true)

  const [followingIds, setFollowingIds] = useState([])
  const [followingLoaded, setFollowingLoaded] = useState(false)
  const [feedTab, setFeedTab] = useState('all')
  const [prefilledMakerName, setPrefilledMakerName] = useState('')
  const [selectedParlor, setSelectedParlor] = useState(null)

  const [isSignUp, setIsSignUp] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [authError, setAuthError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      if (session) {
        fetchProfile(session.user.id)
        fetchFollowing(session.user.id)
      }
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (session) {
        fetchProfile(session.user.id)
        fetchFollowing(session.user.id)
      } else {
        setProfile(null)
        setFollowingIds([])
        setFollowingLoaded(false)
        setCheckIns([])
        setHasMoreCheckIns(true)
        setViewedUserId(null)
        setSelectedCheckInForParlor(null)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  async function fetchProfile(userId) {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single()
    if (data) setProfile(data)
  }

  async function fetchFollowing(userId) {
    const { data } = await supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', userId)
    if (data) {
      setFollowingIds(data.map((row) => row.following_id))
    }
    setFollowingLoaded(true)
  }

  const fetchCheckIns = useCallback(
    async ({ reset = true, offset = 0 } = {}) => {
      if (!session?.user?.id) return

      if (reset) {
        setLoadingFeed(true)
      } else {
        setLoadingMore(true)
      }

      try {
        let query = supabase
          .from('check_ins')
          .select(CHECK_IN_SELECT)
          .order('created_at', { ascending: false })

        if (feedTab === 'following') {
          const allowedUserIds = Array.from(new Set([session.user.id, ...followingIds]))
          query = query.in('user_id', allowedUserIds)
        }

        const { data, error } = await query.range(offset, offset + FEED_PAGE_SIZE - 1)

        if (!error && Array.isArray(data)) {
          setCheckIns((prev) => {
            if (reset) return data
            const seen = new Set(prev.map((row) => row.id))
            const nextRows = data.filter((row) => !seen.has(row.id))
            return [...prev, ...nextRows]
          })
          setHasMoreCheckIns(data.length === FEED_PAGE_SIZE)
        }
      } finally {
        setLoadingFeed(false)
        setLoadingMore(false)
      }
    },
    [session?.user?.id, feedTab, followingIds]
  )

  useEffect(() => {
    if (!session?.user?.id) return
    if (feedTab === 'following' && !followingLoaded) return
    fetchCheckIns({ reset: true, offset: 0 })
  }, [session?.user?.id, feedTab, followingLoaded, fetchCheckIns])

  const refreshFeedFromTop = useCallback(() => {
    const targetCount = Math.max(FEED_PAGE_SIZE, checkIns.length)
    if (!session?.user?.id) return

    let query = supabase
      .from('check_ins')
      .select(CHECK_IN_SELECT)
      .order('created_at', { ascending: false })

    if (feedTab === 'following') {
      const allowedUserIds = Array.from(new Set([session.user.id, ...followingIds]))
      query = query.in('user_id', allowedUserIds)
    }

    query.range(0, targetCount - 1).then(({ data, error }) => {
      if (!error && Array.isArray(data)) {
        setCheckIns(data)
        setHasMoreCheckIns(data.length === targetCount)
      }
    })
  }, [session?.user?.id, feedTab, followingIds, checkIns.length])

  function handleOpenUserProfile(targetUserId) {
    if (!targetUserId || !session) return
    setShowFriendsModal(false)
    setSelectedCheckInForParlor(null)
    if (targetUserId === session.user.id) {
      setViewedUserId(null)
    } else {
      setViewedUserId(targetUserId)
    }
    setActiveTab('profile')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleEmailAuth(e) {
    e.preventDefault()
    setAuthError('')
    setSubmitting(true)

    try {
      if (isSignUp) {
        const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
        if (!cleanUsername) throw new Error('Please choose a username (letters, numbers, underscores).')

        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              username: cleanUsername,
              display_name: username.trim(),
            },
          },
        })
        if (error) throw error
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    } catch (err) {
      setAuthError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-amber-50 text-pink-600 font-semibold">
        Loading Scoop&apos;d!...
      </div>
    )
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-pink-50 via-amber-50 to-white flex flex-col justify-center px-6 py-12">
        <div className="max-w-sm w-full mx-auto bg-white rounded-3xl shadow-lg border border-pink-100 p-7">
          <div className="flex flex-col items-center text-center mb-6">
            <img
              src="/apple-touch-icon.png"
              alt="Scoop'd!"
              className="w-20 h-20 rounded-full object-cover shadow-md border border-pink-100 mb-3"
            />
            <h1 className="text-3xl font-extrabold text-gray-900 tracking-tight">Scoop&apos;d!</h1>
            <p className="text-sm text-gray-500 mt-1">Rate every cone, cup, and pint.</p>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {authError}
            </div>
          )}

          <form onSubmit={handleEmailAuth} className="space-y-3">
            {isSignUp && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Username</label>
                <input
                  type="text"
                  required
                  placeholder="cone_enthusiast"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Email</label>
              <input
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
            >
              {submitting ? 'Please wait...' : isSignUp ? 'Create Account' : 'Log In'}
            </button>
          </form>

          <p className="text-center text-xs text-gray-500 mt-5">
            {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button
              type="button"
              onClick={() => {
                setIsSignUp(!isSignUp)
                setAuthError('')
              }}
              className="text-pink-600 font-semibold hover:underline"
            >
              {isSignUp ? 'Log In' : 'Sign Up'}
            </button>
          </p>
        </div>
      </div>
    )
  }

  const activeProfileId = viewedUserId || session.user.id
  const isViewingOwnProfile = activeProfileId === session.user.id

  return (
    <div className="min-h-screen bg-amber-50/40 pb-24">
      <header className="sticky top-0 z-10 bg-white/90 backdrop-blur border-b border-pink-100 px-4 py-2.5 flex items-center justify-between max-w-lg mx-auto">
        <button
          type="button"
          onClick={() => {
            setViewedUserId(null)
            setActiveTab('feed')
          }}
          className="flex items-center focus:outline-none"
          title="Go to Feed"
        >
          <img
            src="/apple-touch-icon.png"
            alt="Scoop'd!"
            className="w-10 h-10 rounded-full object-cover shadow-xs border border-pink-100"
          />
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFriendsModal(true)}
            title="Fellow Scoopers"
            className="p-2 rounded-full border border-pink-100 bg-pink-50/60 hover:bg-pink-100 text-pink-700"
          >
            <Users className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setPrefilledMakerName('')
              setSelectedParlor(null)
              setShowLogModal(true)
            }}
            className="px-3 py-1.5 rounded-full bg-pink-500 hover:bg-pink-600 text-white text-xs font-bold flex items-center gap-1 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" /> Log Scoop
          </button>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            title="Log out"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="max-w-lg mx-auto p-4">
        {activeTab === 'feed' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFeedTab('all')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
                  feedTab === 'all'
                    ? 'bg-pink-500 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                Everyone
              </button>
              <button
                type="button"
                onClick={() => setFeedTab('following')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
                  feedTab === 'following'
                    ? 'bg-pink-500 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                Following ({followingIds.length})
              </button>
            </div>

            {loadingFeed && checkIns.length === 0 ? (
              <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
                <span>Loading scoops...</span>
              </div>
            ) : checkIns.length === 0 ? (
              <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center shadow-sm">
                <p className="text-lg font-bold text-gray-900">
                  {feedTab === 'following'
                    ? 'No scoops from your circle yet'
                    : `Ready for your first scoop, ${profile?.display_name || 'Scooper'}? 🍦`}
                </p>
                <p className="text-sm text-gray-500 mt-1">
                  {feedTab === 'following'
                    ? 'Tap the fellow scoopers icon in the header to follow friends or switch back to Everyone.'
                    : 'Tap Log Scoop above to add a parlor or brand and rate your first flavor.'}
                </p>
              </div>
            ) : (
              <>
                {checkIns.map((item) => (
                  <ScoopCard
                    key={item.id}
                    item={item}
                    currentUserId={session.user.id}
                    onUpdated={refreshFeedFromTop}
                    onEdit={(target) => setEditingCheckIn(target)}
                    onSelectUser={handleOpenUserProfile}
                    onSelectParlorDetail={(target) => setSelectedCheckInForParlor(target)}
                  />
                ))}

                {hasMoreCheckIns && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => fetchCheckIns({ reset: false, offset: checkIns.length })}
                    className="w-full py-2.5 rounded-2xl bg-white border border-pink-200 hover:bg-pink-50 text-pink-700 font-bold text-xs shadow-2xs transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Loading more scoops...</span>
                      </>
                    ) : (
                      <span>Load More Scoops</span>
                    )}
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'nearby' && (
          <Suspense
            fallback={
              <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center text-xs text-gray-400">
                Loading nearby parlors map...
              </div>
            }
          >
            <NearbyParlorsView
              currentUserId={session.user.id}
              followingIds={followingIds}
              onSelectUser={handleOpenUserProfile}
              onSelectParlor={(parlor) => {
                setPrefilledMakerName(parlor.name)
                setSelectedParlor(parlor)
                setShowLogModal(true)
              }}
            />
          </Suspense>
        )}

        {activeTab === 'profile' && (
          <Suspense
            fallback={
              <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center text-xs text-gray-400">
                Loading profile...
              </div>
            }
          >
            <ProfileView
              userId={activeProfileId}
              currentUserId={session.user.id}
              profile={isViewingOwnProfile ? profile : null}
              checkIns={checkIns}
              followingIds={followingIds}
              onFollowChange={() => fetchFollowing(session.user.id)}
              onBack={() => {
                setViewedUserId(null)
                setActiveTab('feed')
              }}
              onProfileUpdated={() => fetchProfile(session.user.id)}
              onOpenFriends={() => setShowFriendsModal(true)}
              onRefreshFeed={refreshFeedFromTop}
            />
          </Suspense>
        )}
      </main>

      {/* Bottom Navigation Bar */}
      <nav className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-pink-100 z-20">
        <div className="max-w-lg mx-auto grid grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setViewedUserId(null)
              setActiveTab('feed')
            }}
            className={`py-3 flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${
              activeTab === 'feed' ? 'text-pink-600' : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            <Flame className="w-5 h-5" />
            <span>Feed</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setViewedUserId(null)
              setActiveTab('nearby')
            }}
            className={`py-3 flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${
              activeTab === 'nearby' ? 'text-pink-600' : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            <MapPin className="w-5 h-5" />
            <span>Nearby</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setViewedUserId(null)
              setActiveTab('profile')
            }}
            className={`py-3 flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${
              activeTab === 'profile' && isViewingOwnProfile
                ? 'text-pink-600'
                : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            <User className="w-5 h-5" />
            <span>My Profile</span>
          </button>
        </div>
      </nav>

      {selectedCheckInForParlor && (
        <Suspense fallback={null}>
          <ParlorDetailModal
            checkIn={selectedCheckInForParlor}
            onClose={() => setSelectedCheckInForParlor(null)}
            onSelectUser={handleOpenUserProfile}
            onLogAtParlor={(parlor) => {
              setPrefilledMakerName(parlor.name || '')
              setSelectedParlor(parlor)
              setShowLogModal(true)
            }}
          />
        </Suspense>
      )}

      {showLogModal && (
        <Suspense fallback={null}>
          <LogScoopModal
            userId={session.user.id}
            initialMakerName={prefilledMakerName}
            selectedParlor={selectedParlor}
            onClose={() => {
              setShowLogModal(false)
              setPrefilledMakerName('')
              setSelectedParlor(null)
            }}
            onSaved={refreshFeedFromTop}
          />
        </Suspense>
      )}

      {editingCheckIn && (
        <Suspense fallback={null}>
          <EditCheckInModal
            item={editingCheckIn}
            userId={session.user.id}
            onClose={() => setEditingCheckIn(null)}
            onSaved={refreshFeedFromTop}
          />
        </Suspense>
      )}

      {showFriendsModal && (
        <Suspense fallback={null}>
          <FriendsModal
            userId={session.user.id}
            followingIds={followingIds}
            onFollowChange={() => fetchFollowing(session.user.id)}
            onSelectUser={handleOpenUserProfile}
            onClose={() => setShowFriendsModal(false)}
          />
        </Suspense>
      )}
    </div>
  )
}