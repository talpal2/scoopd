import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { compressScoopImage } from '../lib/imageUtils'
import { ICE_CREAM_STYLES, VESSELS, DEFAULT_TASTING_NOTES } from '../constants/iceCreamOptions'
import { X, Camera, MapPin, Plus, Sparkles } from 'lucide-react'

const RATING_VALUES = Array.from({ length: 11 }, (_, idx) => idx * 0.5)

export default function LogScoopModal({ userId, onClose, onSaved }) {
  const [makers, setMakers] = useState([])
  const [selectedMakerId, setSelectedMakerId] = useState('')
  const [showNewMaker, setShowNewMaker] = useState(false)
  const [newMakerName, setNewMakerName] = useState('')
  const [newMakerType, setNewMakerType] = useState('parlor')
  const [newMakerCity, setNewMakerCity] = useState('')
  const [newMakerCountry, setNewMakerCountry] = useState('')

  const [flavorName, setFlavorName] = useState('')
  const [baseStyle, setBaseStyle] = useState(ICE_CREAM_STYLES[0])
  const [selectedFlavorId, setSelectedFlavorId] = useState(null)
  const [similarFlavors, setSimilarFlavors] = useState([])

  const [rating, setRating] = useState(4.0)
  const [vessel, setVessel] = useState('')
  const [selectedNotes, setSelectedNotes] = useState([])
  const [customNote, setCustomNote] = useState('')
  const [comment, setComment] = useState('')
  const [photoFile, setPhotoFile] = useState(null)
  const [coords, setCoords] = useState(null)

  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    loadMakers()
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => {}
      )
    }
  }, [])

  useEffect(() => {
    const query = flavorName.trim()
    setSelectedFlavorId(null)
    if (!selectedMakerId || query.length < 2) {
      setSimilarFlavors([])
      return
    }

    const timer = setTimeout(async () => {
      const { data } = await supabase.rpc('search_similar_flavors', {
        target_maker_id: selectedMakerId,
        search_query: query,
      })
      if (data) setSimilarFlavors(data)
    }, 200)

    return () => clearTimeout(timer)
  }, [flavorName, selectedMakerId])

  async function loadMakers() {
    const { data } = await supabase.from('makers').select('*').order('name', { ascending: true })
    if (data) {
      setMakers(data)
      if (data.length > 0) setSelectedMakerId(data[0].id)
    }
  }

  function toggleNote(note) {
    setSelectedNotes((prev) =>
      prev.includes(note) ? prev.filter((item) => item !== note) : [...prev, note]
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

  async function handleCreateMaker(e) {
    e.preventDefault()
    setErrorMsg('')
    const cleanName = newMakerName.trim()
    if (!cleanName) return

    const { data, error } = await supabase
      .from('makers')
      .insert({
        name: cleanName,
        type: newMakerType,
        city: newMakerCity.trim() || null,
        country: newMakerCountry.trim() || null,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        created_by: userId,
      })
      .select()
      .single()

    if (error) {
      setErrorMsg(error.message)
      return
    }

    setMakers((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)))
    setSelectedMakerId(data.id)
    setShowNewMaker(false)
    setNewMakerName('')
    setNewMakerCity('')
    setNewMakerCountry('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setErrorMsg('')

    if (!selectedMakerId) {
      setErrorMsg('Please select or add a Parlor or Packaged Brand first.')
      return
    }
    if (!flavorName.trim()) {
      setErrorMsg('Please enter a flavor name.')
      return
    }

    setSaving(true)
    try {
      let flavorId = selectedFlavorId

      if (!flavorId) {
        const { data: existingExact } = await supabase
          .from('flavors')
          .select('id')
          .eq('maker_id', selectedMakerId)
          .ilike('name', flavorName.trim())
          .maybeSingle()

        if (existingExact) {
          flavorId = existingExact.id
        } else {
          const { data: createdFlavor, error: flavorError } = await supabase
            .from('flavors')
            .insert({
              maker_id: selectedMakerId,
              name: flavorName.trim(),
              base_style: baseStyle,
              created_by: userId,
            })
            .select()
            .single()
          if (flavorError) throw flavorError
          flavorId = createdFlavor.id
        }
      }

      let photoUrl = null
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
        photoUrl = publicUrlData.publicUrl
      }

      const { error: checkinError } = await supabase.from('check_ins').insert({
        user_id: userId,
        flavor_id: flavorId,
        rating,
        vessel: vessel || null,
        comment: comment.trim() || null,
        tasting_notes: selectedNotes,
        photo_url: photoUrl,
        checkin_lat: coords?.lat ?? null,
        checkin_lng: coords?.lng ?? null,
      })

      if (checkinError) throw checkinError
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
          <h2 className="text-lg font-extrabold text-gray-900">Log a Scoop</h2>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Maker (Parlor or Packaged Brand) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-gray-700">Parlor or Brand</label>
              <button
                type="button"
                onClick={() => setShowNewMaker(!showNewMaker)}
                className="text-xs font-semibold text-pink-600 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> {showNewMaker ? 'Cancel' : 'Add New'}
              </button>
            </div>

            {showNewMaker ? (
              <div className="p-3 rounded-2xl bg-pink-50/60 border border-pink-100 space-y-2.5">
                <input
                  type="text"
                  placeholder="Shop or brand name (e.g., Salt & Straw, Jeni's)"
                  value={newMakerName}
                  onChange={(e) => setNewMakerName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newMakerType}
                    onChange={(e) => setNewMakerType(e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                  >
                    <option value="parlor">Parlor</option>
                    <option value="packaged_brand">Packaged Brand</option>
                    <option value="both">Both</option>
                  </select>
                  <input
                    type="text"
                    placeholder="City"
                    value={newMakerCity}
                    onChange={(e) => setNewMakerCity(e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Country"
                    value={newMakerCountry}
                    onChange={(e) => setNewMakerCountry(e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCreateMaker}
                  className="w-full py-2 rounded-xl bg-pink-500 text-white text-xs font-semibold"
                >
                  Save Parlor / Brand
                </button>
              </div>
            ) : (
              <select
                value={selectedMakerId}
                onChange={(e) => setSelectedMakerId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm bg-white"
              >
                {makers.length === 0 && <option value="">No parlors yet — click Add New</option>}
                {makers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.type === 'parlor' ? 'Parlor' : m.type === 'packaged_brand' ? 'Brand' : 'Parlor & Brand'}
                    {m.city ? ` • ${m.city}` : ''})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Flavor + Fuzzy Duplicate Prompt */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Flavor Name</label>
            <input
              type="text"
              required
              placeholder="e.g., Honey Lavender, Mint Chip"
              value={flavorName}
              onChange={(e) => setFlavorName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm"
            />

            {similarFlavors.length > 0 && !selectedFlavorId && (
              <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                <p className="text-[11px] font-semibold text-amber-800 flex items-center gap-1 mb-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> Did you mean an existing flavor?
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {similarFlavors.map((sim) => (
                    <button
                      key={sim.id}
                      type="button"
                      onClick={() => {
                        setFlavorName(sim.name)
                        setBaseStyle(sim.base_style || ICE_CREAM_STYLES[0])
                        setSelectedFlavorId(sim.id)
                        setSimilarFlavors([])
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-medium text-gray-800 hover:bg-amber-100"
                    >
                      {sim.name} {sim.avg_rating ? `(${sim.avg_rating}★)` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Required Rating (0.0 to 5.0 in 0.5 steps) */}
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

          {/* Optional Style & Vessel */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Style (Optional)</label>
              <select
                value={baseStyle}
                onChange={(e) => setBaseStyle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
              >
                {ICE_CREAM_STYLES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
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
          </div>

          {/* Optional Tasting Notes + Custom Tag */}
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

          {/* Optional Comment */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Comment (Optional)</label>
            <textarea
              rows={2}
              placeholder="How did it taste?"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>

          {/* Optional Photo + GPS Status */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-gray-300 text-xs font-semibold text-gray-700 cursor-pointer hover:bg-gray-50">
              <Camera className="w-4 h-4 text-pink-500" />
              <span>{photoFile ? photoFile.name : 'Add Photo (Optional)'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
              />
            </label>

            <span className="text-[11px] text-gray-400 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              {coords ? 'GPS captured' : 'Location optional'}
            </span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 text-white font-bold text-sm shadow-sm transition disabled:opacity-50"
          >
            {saving ? 'Saving Scoop...' : 'Post Scoop! 🍦'}
          </button>
        </form>
      </div>
    </div>
  )
}
