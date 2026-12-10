import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { compressScoopImage } from '../lib/imageUtils'
import { VESSELS, DEFAULT_TASTING_NOTES } from '../constants/iceCreamOptions'
import { isCheckInAtHome, SCOOPD_AT_HOME_LABEL } from './LogScoopModal'
import { X, Camera, Trash2, Home } from 'lucide-react'

const RATING_VALUES = Array.from({ length: 11 }, (_, idx) => idx * 0.5)

export default function EditCheckInModal({ item, userId, onClose, onSaved }) {
  const [rating, setRating] = useState(Number(item.rating))
  const [isAtHome, setIsAtHome] = useState(() => isCheckInAtHome(item))
  const [vessel, setVessel] = useState(item.vessel || '')
  const [selectedNotes, setSelectedNotes] = useState(
    Array.isArray(item.tasting_notes) ? item.tasting_notes : []
  )
  const [customNote, setCustomNote] = useState('')
  const [comment, setComment] = useState(item.comment || '')
  const [photoUrl, setPhotoUrl] = useState(item.photo_url || null)
  const [photoFile, setPhotoFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  function toggleNote(note) {
    setSelectedNotes((prev) =>
      prev.includes(note) ? prev.filter((n) => n !== note) : [...prev, note]
    )
  }

  function handleAddCustomNote(e) {
    e.preventDefault()
    const clean = customNote.trim()
    if (!clean) return
    if (!selectedNotes.includes(clean)) {
      setSelectedNotes((prev) => [...prev, clean])
    }
    setCustomNote('')
  }

  async function handleSave(e) {
    e.preventDefault()
    setErrorMsg('')
    setSaving(true)

    try {
      let nextPhotoUrl = photoUrl

      if (photoFile) {
        const compressed = await compressScoopImage(photoFile)
        const filePath = `${userId}/${Date.now()}-${compressed.name}`
        const { error: uploadError } = await supabase.storage
          .from('scoop-photos')
          .upload(filePath, compressed)
        if (uploadError) throw uploadError

        const { data: publicUrlData } = supabase.storage
          .from('scoop-photos')
          .getPublicUrl(filePath)
        nextPhotoUrl = publicUrlData.publicUrl
      }

      const updatePayload = {
        rating,
        vessel: vessel || null,
        comment: comment.trim() || null,
        tasting_notes: selectedNotes,
        photo_url: nextPhotoUrl,
        is_at_home: isAtHome,
        location_label: isAtHome ? SCOOPD_AT_HOME_LABEL : null,
      }

      if (isAtHome) {
        updatePayload.checkin_lat = null
        updatePayload.checkin_lng = null
      }

      const { error: updateError } = await supabase
        .from('check_ins')
        .update(updatePayload)
        .eq('id', item.id)
        .eq('user_id', userId)

      if (updateError) throw updateError
      onSaved()
      onClose()
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-extrabold text-gray-900">Edit Scoop</h2>
            <p className="text-xs text-pink-600 font-medium">
              {item.flavors?.name} • {item.flavors?.makers?.name}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200/80 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>{SCOOPD_AT_HOME_LABEL}</span>
              </p>
              <p className="text-[11px] text-amber-900/80 mt-0.5">
                {isAtHome
                  ? 'Marked as at home without location coordinates.'
                  : 'Toggle on if you had this scoop at home.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isAtHome}
              onClick={() => setIsAtHome((prev) => !prev)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition shrink-0 ${
                isAtHome
                  ? 'bg-pink-500 text-white border-pink-500 shadow-2xs'
                  : 'bg-white text-gray-700 border-amber-300 hover:bg-amber-100/60'
              }`}
            >
              {isAtHome ? 'At Home: ON' : 'At Home: OFF'}
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-gray-700">Rating (Required)</label>
              <span className="text-sm font-extrabold text-pink-600">{rating.toFixed(1)} / 5.0 🍦</span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {RATING_VALUES.map((val) => {
                const active = rating === val
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setRating(val)}
                    className={`py-2 rounded-xl text-xs font-bold border transition ${
                      active
                        ? 'bg-pink-500 text-white border-pink-500 shadow-xs'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-pink-50'
                    }`}
                  >
                    {val.toFixed(1)}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Vessel (Optional)</label>
            <select
              value={vessel}
              onChange={(e) => setVessel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
            >
              <option value="">None / Not specified</option>
              {VESSELS.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              Tasting Notes (Optional)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(new Set([...DEFAULT_TASTING_NOTES, ...selectedNotes])).map((note) => {
                const active = selectedNotes.includes(note)
                return (
                  <button
                    key={note}
                    type="button"
                    onClick={() => toggleNote(note)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                      active
                        ? 'bg-amber-400/30 border-amber-500 text-amber-950 font-semibold'
                        : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {note}
                  </button>
                )
              })}
            </div>
            <div className="flex gap-2 mt-2">
              <input
                type="text"
                placeholder="Add custom tasting note..."
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddCustomNote(e)
                }}
                className="flex-1 px-3 py-1.5 rounded-xl border border-gray-200 text-xs"
              />
              <button
                type="button"
                onClick={handleAddCustomNote}
                className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-semibold text-gray-700"
              >
                + Add
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Comment (Optional)</label>
            <textarea
              rows={2}
              placeholder="Update your tasting notes..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-gray-300 text-xs font-semibold text-gray-700 cursor-pointer hover:bg-gray-50">
                <Camera className="w-4 h-4 text-pink-500" />
                <span>{photoFile ? photoFile.name : photoUrl ? 'Replace Photo' : 'Add Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                />
              </label>

              {(photoUrl || photoFile) && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoUrl(null)
                    setPhotoFile(null)
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove Photo
                </button>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 text-white font-bold text-sm shadow-sm transition disabled:opacity-50"
          >
            {saving ? 'Saving Changes...' : 'Save Changes'}
          </button>
        </form>
      </div>
    </div>
  )
}