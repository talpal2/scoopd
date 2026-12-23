import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { compressScoopImage } from '../lib/imageUtils'
import { Camera, Check, IceCream, Pencil, UserCheck, UserPlus, X } from 'lucide-react'

const BIO_MAX_LENGTH = 150
const GO_TO_MAX_LENGTH = 80

export default function ProfileHeaderCard({
  userId,
  currentUserId,
  profile,
  isOwnProfile,
  followingIds = [],
  onFollowChange,
  onProfileUpdated,
  startEditing = false,
  onEditingClosed,
}) {
  const [displayName, setDisplayName] = useState('')
  const [bio, setBio] = useState('')
  const [goToOrder, setGoToOrder] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarFile, setAvatarFile] = useState(null)

  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [followBusy, setFollowBusy] = useState(false)
  const [savedBanner, setSavedBanner] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // Read when the profile loads, so a change to it alone never resets the form
  const startEditingRef = useRef(startEditing)
  useEffect(() => {
    startEditingRef.current = startEditing
  }, [startEditing])

  useEffect(() => {
    setDisplayName(profile?.display_name || '')
    setBio(profile?.bio || '')
    setGoToOrder(profile?.go_to_order || '')
    setAvatarUrl(profile?.avatar_url || '')
    setAvatarFile(null)
    setIsEditing(isOwnProfile && startEditingRef.current)
    setSavedBanner(false)
    setErrorMsg('')
  }, [profile, userId, isOwnProfile])

  useEffect(() => {
    if (!savedBanner) return
    const timer = setTimeout(() => setSavedBanner(false), 2500)
    return () => clearTimeout(timer)
  }, [savedBanner])

  const activeName =
    (isEditing ? displayName : profile?.display_name) ||
    (profile?.username ? `@${profile.username}` : 'Scooper')
  const activeBio = (isEditing ? bio : profile?.bio || '').trim()
  const activeGoToOrder = (isEditing ? goToOrder : profile?.go_to_order || '').trim()
  const isFollowingViewedUser = !isOwnProfile && followingIds.includes(userId)

  function handleStartEdit() {
    setDisplayName(profile?.display_name || '')
    setBio(profile?.bio || '')
    setGoToOrder(profile?.go_to_order || '')
    setAvatarUrl(profile?.avatar_url || '')
    setAvatarFile(null)
    setErrorMsg('')
    setSavedBanner(false)
    setIsEditing(true)
  }

  function handleCancelEdit() {
    setDisplayName(profile?.display_name || '')
    setBio(profile?.bio || '')
    setGoToOrder(profile?.go_to_order || '')
    setAvatarUrl(profile?.avatar_url || '')
    setAvatarFile(null)
    setErrorMsg('')
    setIsEditing(false)
    startEditingRef.current = false
    if (onEditingClosed) onEditingClosed()
  }

  async function handleToggleFollow() {
    if (isOwnProfile || !currentUserId || !userId || followBusy) return
    setFollowBusy(true)
    setErrorMsg('')
    const isFollowing = followingIds.includes(userId)

    try {
      if (isFollowing) {
        const { error } = await supabase
          .from('follows')
          .delete()
          .eq('follower_id', currentUserId)
          .eq('following_id', userId)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('follows')
          .insert({ follower_id: currentUserId, following_id: userId })
        if (error) throw error
      }
      if (onFollowChange) onFollowChange()
    } catch (err) {
      setErrorMsg(err.message || 'Could not update follow status.')
    } finally {
      setFollowBusy(false)
    }
  }

  async function handleSaveProfile(e) {
    e.preventDefault()
    if (!isOwnProfile || !currentUserId || saving) return
    setErrorMsg('')
    setSavedBanner(false)
    setSaving(true)

    try {
      let nextAvatarUrl = profile?.avatar_url || null

      if (avatarFile) {
        const compressed = await compressScoopImage(avatarFile, 512, 0.8)
        const filePath = `avatars/${currentUserId}-${Date.now()}.jpg`
        const { error: uploadError } = await supabase.storage
          .from('scoop-photos')
          .upload(filePath, compressed)
        if (uploadError) throw uploadError

        const { data: urlData } = supabase.storage
          .from('scoop-photos')
          .getPublicUrl(filePath)
        nextAvatarUrl = urlData.publicUrl
      }

      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          display_name: displayName.trim() || null,
          bio: bio.trim() || null,
          go_to_order: goToOrder.trim() || null,
          avatar_url: nextAvatarUrl,
        })
        .eq('id', currentUserId)

      if (updateError) throw updateError

      setAvatarUrl(nextAvatarUrl || '')
      setAvatarFile(null)
      setIsEditing(false)
      setSavedBanner(true)
      startEditingRef.current = false
      if (onEditingClosed) onEditingClosed()
      if (onProfileUpdated) onProfileUpdated({ hasName: Boolean(displayName.trim()) })
    } catch (err) {
      setErrorMsg(err.message || 'Could not save profile.')
    } finally {
      setSaving(false)
    }
  }

  const displayedAvatar = isEditing ? avatarUrl : profile?.avatar_url || ''

  return (
    <section className="bg-white rounded-2xl border border-pink-100 p-5 shadow-xs space-y-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="relative shrink-0">
            {displayedAvatar ? (
              <img
                src={displayedAvatar}
                alt={activeName}
                className="w-16 h-16 rounded-2xl object-cover border border-pink-200"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-pink-100 text-pink-600 font-extrabold text-xl flex items-center justify-center">
                {(profile?.display_name || profile?.username || 'S')[0].toUpperCase()}
              </div>
            )}

            {isOwnProfile && isEditing && (
              <label
                title="Change profile photo"
                className="absolute -bottom-1.5 -right-1.5 p-1.5 rounded-full bg-pink-500 text-white shadow-xs cursor-pointer hover:bg-pink-600 ring-2 ring-white"
              >
                <Camera className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) {
                      setAvatarFile(f)
                      setAvatarUrl(URL.createObjectURL(f))
                    }
                  }}
                />
              </label>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-lg font-extrabold text-gray-900 break-words leading-tight">
              {activeName}
            </h2>
            {profile?.username && (
              <p className="text-xs text-gray-500 truncate">@{profile.username}</p>
            )}

            {!isEditing && activeBio && (
              <p className="text-xs text-gray-700 whitespace-pre-line break-words pt-0.5 leading-relaxed">
                {activeBio}
              </p>
            )}
          </div>
        </div>

        {isOwnProfile ? (
          !isEditing && (
            <button
              type="button"
              data-tour="edit-profile"
              onClick={handleStartEdit}
              className="px-3 py-1.5 rounded-xl border border-pink-200 bg-pink-50/60 hover:bg-pink-100/70 text-pink-700 text-xs font-bold flex items-center gap-1.5 shrink-0 transition cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </button>
          )
        ) : (
          <button
            type="button"
            disabled={followBusy}
            onClick={handleToggleFollow}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition disabled:opacity-50 ${
              isFollowingViewedUser
                ? 'bg-pink-100 text-pink-700 hover:bg-pink-200'
                : 'bg-pink-500 text-white hover:bg-pink-600 shadow-2xs'
            }`}
          >
            {isFollowingViewedUser ? (
              <>
                <UserCheck className="w-3.5 h-3.5" /> Following
              </>
            ) : (
              <>
                <UserPlus className="w-3.5 h-3.5" /> Follow
              </>
            )}
          </button>
        )}
      </div>

      {!isEditing && activeGoToOrder && (
        <div className="flex items-start gap-2 text-xs text-gray-800 bg-pink-50/80 border border-pink-100 px-3 py-2 rounded-xl leading-snug">
          <IceCream className="w-4 h-4 text-pink-500 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <span className="font-semibold text-gray-500 mr-1.5">Go-to:</span>
            <span className="font-bold text-gray-900 break-words">{activeGoToOrder}</span>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {savedBanner && !isEditing && (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
          <Check className="w-4 h-4" /> Profile updated!
        </div>
      )}

      {isOwnProfile && isEditing && (
        <form onSubmit={handleSaveProfile} className="space-y-3 pt-2 border-t border-pink-100/80">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Real Name (Optional)
            </label>
            <input
              type="text"
              placeholder="Your real name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-gray-700">
                Bio (Optional)
              </label>
              <span className="text-[10px] font-medium text-gray-400 tabular-nums">
                {bio.length}/{BIO_MAX_LENGTH}
              </span>
            </div>
            <textarea
              rows={2}
              maxLength={BIO_MAX_LENGTH}
              placeholder="Tell fellow scoopers a little about yourself..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-pink-400 resize-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-gray-700">
                Go-To Order (Optional)
              </label>
              <span className="text-[10px] font-medium text-gray-400 tabular-nums">
                {goToOrder.length}/{GO_TO_MAX_LENGTH}
              </span>
            </div>
            <input
              type="text"
              maxLength={GO_TO_MAX_LENGTH}
              placeholder="e.g., Pistachio + dark chocolate in a waffle cone"
              value={goToOrder}
              onChange={(e) => setGoToOrder(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-pink-400"
            />
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={saving}
              onClick={handleCancelEdit}
              className="flex-1 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-bold text-xs transition disabled:opacity-50 inline-flex items-center justify-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white font-bold text-xs shadow-xs transition disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}