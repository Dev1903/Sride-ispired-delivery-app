import Icon from "@/shared/ui/Icon.jsx";
import PagePanel from "@/shared/ui/PagePanel.jsx";
import RequesterDeliveryDetails from "@/features/deliveries/RequesterDeliveryDetails.jsx";

export default function HistoryPage({ accepted, deliveryTracking, mapboxToken, onRate }) {
  const completed = accepted.filter((item) => item.status === "Delivered");
  return (
    <PagePanel kicker="EVERY MILE ADDS UP" title="Your history" copy="A little good goes a long way.">
      <div className="history-summary"><span>DELIVERIES COMPLETED</span><b>{completed.length}</b><small>Every delivery is one less dedicated trip.</small></div>
      <div className="delivery-list">
        {completed.map((item) => (
          <div className="delivery-row history-row" key={item.id}>
            <span className={`item-icon ${item.color}`}><Icon name={item.icon} size={20} /></span>
            <div className="delivery-info"><b>{item.item}</b><small>{item.from} <Icon name="arrow" size={12} /> {item.to}</small></div>
            <span className="delivery-status status-delivered">Delivered</span>
            <b className="history-reward">{item.isRequester ? `Fee ₹${item.reward}` : `+₹${item.reward}`}</b>
            {item.isRequester && <RequesterDeliveryDetails delivery={item} tracking={deliveryTracking[item.id]} mapboxToken={mapboxToken} />}
            {item.isRequester && item.traveller_id && !item.myRating && <button className="secondary-button" onClick={() => onRate(item)}>Rate your traveller</button>}
            {item.isRequester && item.myRating && <span className="rating-thanks">Your rating: {Array.from({ length: item.myRating.stars }, (_, index) => <Icon key={index} name="star" size={11} />)} · Thanks for the feedback</span>}
            {!item.isRequester && item.deliveryRating && <span className="rating-thanks">Requester rating: {Array.from({ length: item.deliveryRating.stars }, (_, index) => <Icon key={index} name="star" size={11} />)}</span>}
          </div>
        ))}
      </div>
    </PagePanel>
  );
}
