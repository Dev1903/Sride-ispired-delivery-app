import Icon from "@/shared/ui/Icon.jsx";
import PagePanel from "@/shared/ui/PagePanel.jsx";

export default function EarningsPage({ earnings, accepted, supabaseConfigured, formatDeadline }) {
  const completed = supabaseConfigured && earnings ? earnings.deliveries : accepted.filter((item) => !item.isRequester && item.status === "Delivered");
  const total = supabaseConfigured && earnings ? earnings.total : completed.reduce((sum, item) => sum + Number(item.reward_inr || item.reward || 0), 0);
  const average = supabaseConfigured ? earnings?.averageRating : null;
  const ratingCount = supabaseConfigured ? earnings?.ratingCount || 0 : 0;

  return (
    <PagePanel kicker="YOUR DELIVERY INCOME" title="Earnings" copy="A clear view of rewards you’ve earned by carrying items along your route.">
      <div className="earnings-overview">
        <article className="earnings-card earnings-total"><small>RECORDED DELIVERY FEES</small><b>₹{total.toLocaleString("en-IN")}</b><span>Across {completed.length} completed {completed.length === 1 ? "delivery" : "deliveries"}</span></article>
        <article className="earnings-card"><small>COMPLETED DELIVERIES</small><b>{completed.length}</b><span>Only delivered items count here</span></article>
        <article className="earnings-card"><small>TRAVELLER RATING</small><b>{average ? <>{average.toFixed(1)} <Icon name="star" size={14} /></> : "—"}</b><span>{ratingCount ? `${ratingCount} requester rating${ratingCount === 1 ? "" : "s"}` : "Ratings appear after requesters review deliveries"}</span></article>
      </div>
      <div className="earnings-ledger-heading"><h3>Delivery earnings</h3><small>Agreed fee · Recorded when marked delivered</small></div>
      {completed.length ? <div className="delivery-list earnings-ledger">{completed.map((item) => <div className="delivery-row" key={item.id}><span className="item-icon mint"><Icon name="box" size={20} /></span><div className="delivery-info"><b>{item.item}</b><small>{item.from || item.requester_name || "Delivery"} {item.delivered_at ? `· ${formatDeadline(item.delivered_at)}` : "· Delivered"}</small></div><span className="delivery-status status-delivered">Completed</span><b className="history-reward">+₹{item.reward_inr || item.reward}</b></div>)}</div> : <div className="requester-empty"><b>No earnings yet</b><small>Accept a route match and complete a delivery to see it here.</small></div>}
      <p className="earnings-payment-note">These are agreed delivery fees recorded in Wayfarer. Online payment and cash-out will need a payment provider setup.</p>
    </PagePanel>
  );
}
