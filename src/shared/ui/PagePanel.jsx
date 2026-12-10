import Icon from "@/shared/ui/Icon.jsx";

function PagePanel({ kicker, title, copy, action, onAction, children }) {
  return (
    <section className="subpage">
      <div className="section-kicker">{kicker}</div>
      <h1>
        {title}
        <span>.</span>
      </h1>
      <p>{copy}</p>
      {action && (
        <button className="primary-button subpage-action" onClick={onAction}>
          <Icon name="plus" size={16} />
          {action}
        </button>
      )}
      <div className="subpage-content">{children}</div>
    </section>
  );
}

export default PagePanel;
