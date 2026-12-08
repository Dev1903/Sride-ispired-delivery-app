import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { firestore } from './firebaseClient.js'

const deliveryRequests = () => collection(firestore, 'deliveryRequests')

function withId(snapshot) {
  return snapshot.docs.map((item) => {
    const data = item.data()
    const status = data.status === 'picked_up' ? 'Picked up' : data.status === 'in_transit' ? 'In transit' : data.status.charAt(0).toUpperCase() + data.status.slice(1)
    const name = data.requesterName || 'Traveller'
    const initials = name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()
    return { ...data, id: item.id, name, initials, color: data.color || 'lavender', icon: data.icon || '◇', status }
  })
}

export function watchOpenRequests(onChange, onError) {
  return onSnapshot(
    query(deliveryRequests(), where('status', '==', 'open')),
    (snapshot) => onChange(withId(snapshot)),
    onError,
  )
}

export function watchTravellerDeliveries(userId, onChange, onError) {
  return onSnapshot(
    query(deliveryRequests(), where('travellerId', '==', userId)),
    async (snapshot) => {
      try {
        const deliveries = await Promise.all(snapshot.docs.map(async (item) => {
          const data = item.data()
          const details = await getDoc(doc(firestore, 'deliveryRequests', item.id, 'private', 'details'))
          return withId({ docs: [{ id: item.id, data: () => ({ ...data, ...(details.exists() ? details.data() : {}) }) }] })[0]
        }))
        onChange(deliveries)
      } catch (error) {
        onError(error)
      }
    },
    onError,
  )
}

export function watchJourney(userId, onChange, onError) {
  return onSnapshot(doc(firestore, 'journeys', userId), (snapshot) => {
    if (snapshot.exists()) onChange(snapshot.data())
  }, onError)
}

export function saveJourney(userId, journey) {
  return setDoc(
    doc(firestore, 'journeys', userId),
    { ...journey, travellerId: userId, updatedAt: serverTimestamp() },
    { merge: true },
  )
}

export function createDeliveryRequest(user, request) {
  const requestRef = doc(deliveryRequests())
  const publicRequest = { ...request }
  const from = publicRequest.from
  const to = publicRequest.to
  delete publicRequest.id
  delete publicRequest.from
  delete publicRequest.to
  const batch = writeBatch(firestore)
  batch.set(requestRef, {
    ...publicRequest,
    from: areaName(from),
    to: areaName(to),
    status: 'open',
    requesterId: user.uid,
    requesterName: user.displayName || user.email?.split('@')[0] || 'Requester',
    createdAt: serverTimestamp(),
  })
  batch.set(doc(firestore, 'deliveryRequests', requestRef.id, 'private', 'details'), {
    from,
    to,
    requesterId: user.uid,
  })
  return batch.commit()
}

function areaName(address) {
  const parts = address.split(',').map((part) => part.trim()).filter(Boolean)
  return parts.at(-1) || address
}

export function acceptDelivery(requestId, user) {
  const requestRef = doc(firestore, 'deliveryRequests', requestId)
  return runTransaction(firestore, async (transaction) => {
    const current = await transaction.get(requestRef)
    if (!current.exists() || current.data().status !== 'open') {
      throw new Error('This delivery has already been accepted.')
    }
    transaction.update(requestRef, {
      status: 'accepted',
      travellerId: user.uid,
      travellerName: user.displayName || user.email?.split('@')[0] || 'Traveller',
      acceptedAt: serverTimestamp(),
    })
  })
}

export function updateDeliveryStatus(requestId, status) {
  return updateDoc(doc(firestore, 'deliveryRequests', requestId), {
    status,
    updatedAt: serverTimestamp(),
  })
}
