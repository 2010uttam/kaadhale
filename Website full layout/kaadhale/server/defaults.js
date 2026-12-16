/**
 * Default editable site content. Everything here can be changed by the admin
 * from the Admin panel (stored in the `settings` table, key = "site").
 * All values are plain text — never HTML — and are rendered with textContent.
 */

const UPDATED = '2026-12-16';

module.exports = {
  brand: {
    name: 'KAADHALE',
    telugu: 'కాధాలే',
    tagline: 'Pure Vegetarian · Secunderabad',
    vegNote: '100% Pure Vegetarian kitchen · No onion-garlic? Ask our staff'
  },
  announcement: {
    text: 'Reserve a table online for ₹100 — the fee is fully adjusted against your bill.',
    active: true
  },
  hero: {
    kicker: 'Pure Vegetarian · Est. in the heart of Secunderabad',
    headline: 'Ghee-kissed tiffins, crisp dosas & bottomless filter coffee — served slow and cozy.',
    sub: 'Kaadhale is a warm, family-friendly South Indian kitchen just beside the Clock Tower on Sarojini Devi Road. Walk through the restaurant in 3D, browse the full menu, book a table or order home delivery.'
  },
  about: {
    heading: 'A little South Indian home beside the Clock Tower',
    body1: 'Kaadhale began with a simple idea — that a good idli needs nothing more than patience, a well-fermented batter and a generous spoon of ghee. Our kitchen is 100% pure vegetarian and cooks the classics the long way: batters ground in-house, podi roasted and ground fresh, sambar simmered with home-style proportions, and filter coffee decocted the traditional way.',
    body2: 'The room is built for lingering — cane-and-cushion seating, warm wall lamps, terrazzo floors and a palm in the corner. Come for breakfast on your way to work, stay for a slow brunch with family, or drop in for a plate of mirchi bajji and jaggery chai in the evening.',
    body3: 'From Rayalaseema erra kaaram dosas and Andhra pesarattu to Hyderabadi Osmania biscuits and bandi-style noodles, the menu travels across the Deccan — always vegetarian, always cooked to order.'
  },
  contact: {
    phone: '+91 88857 01851',
    phoneRaw: '08885701851',
    email: 'hello@kaadhale.in',
    addressLine1: '1-1-8, Sarojini Devi Road, opp. Clock Tower',
    addressLine2: 'Kummari Guda, Shivaji Nagar, Secunderabad, Telangana 500003',
    plusCode: 'CFRW+7X Secunderabad, Telangana',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Kaadhale+Restaurant+Sarojini+Devi+Road+Secunderabad',
    hours: [
      { days: 'Monday – Sunday', time: '7:00 AM – 11:00 PM' },
      { days: 'Kitchen last order', time: '10:30 PM' },
      { days: 'Breakfast', time: '7:00 AM – 11:30 AM' },
      { days: 'Dinner', time: '7:00 PM – 11:00 PM' }
    ]
  },
  google: {
    rating: '4.6',
    count: '6,895',
    priceRange: '₹200–400 per person',
    summary: "Diners like this restaurant's delicious and authentic South Indian food, with many praising the thalis, dosas, and filter coffee. They also highlight the pleasant ambiance, describing it as clean, cozy, and family-friendly. Visitors consistently mention the excellent and attentive service provided by the staff.",
    note: 'Rating and review count as listed on Google Maps when this site was built (December 2026).'
  },
  theme: 'copper',
  policies: {
    updated: UPDATED,
    terms: `TERMS & CONDITIONS

Last updated: 16 December 2026

1. About us
This website is operated by Kaadhale ("Kaadhale", "we", "us"), a pure vegetarian restaurant located at 1-1-8, Sarojini Devi Road, opp. Clock Tower, Kummari Guda, Shivaji Nagar, Secunderabad, Telangana 500003. By browsing this website, creating an account, reserving a table or placing an order, you agree to these Terms.

2. Eligibility
You must be at least 18 years old, or use this website under the supervision of a parent or guardian, to create an account or place an order. You agree to give accurate, current information and to keep your login credentials private.

3. Prices and menu
All prices are in Indian Rupees (₹) and are subject to applicable taxes, which are shown at checkout. Menu items, prices and availability may change without notice. Photographs of dishes are indicative; actual presentation may vary. While we take care to describe dishes accurately, our kitchen handles nuts, dairy, gluten and spices, so please inform our staff of any allergy before ordering.

4. Orders
An order is accepted only when you receive an order confirmation on screen and by email. If an item becomes unavailable after you order, we may cancel that item or the order and refund the amount paid for it. Delivery is available only within our service area; delivery times are estimates and depend on traffic and weather.

5. Table reservations
Online reservations are available for a limited set of tables (65% of our seating) in 2-hour slots between 7:00 AM and 11:00 PM. A reservation fee of ₹100 applies per booking. The fee is fully adjusted against your bill. A reservation number and table number are issued when the booking is confirmed. Tables are held for 15 minutes past the booking time; after that the table may be released to waiting guests.

6. Payments
Payments are accepted by card and UPI. Payment details are processed by our payment partner and are never stored on our servers. You confirm that the card or UPI account used belongs to you.

7. Cancellations and refunds
Cancellation and refund rules are set out in our Refund Policy, which forms part of these Terms.

8. Your content
If you submit a review or message, you confirm it is truthful, your own, and does not contain unlawful, abusive or misleading content. We may moderate, edit or remove content that breaks these rules. Reviews are published only after moderation.

9. Acceptable use
You agree not to misuse the website, attempt to access accounts or systems you are not authorised to use, scrape or copy the website's code, or interfere with its normal operation.

10. Intellectual property
The Kaadhale name, logo, menu descriptions and photographs on this website belong to Kaadhale or are used with permission. You may print menu pages for personal, non-commercial use.

11. Liability
We provide this website on an "as is" basis and take reasonable care to keep it accurate and available. To the extent permitted by law, our liability for any claim relating to an order is limited to the amount paid for that order. Nothing in these Terms limits your rights under Indian consumer law.

12. Governing law
These Terms are governed by the laws of India. Courts in Hyderabad, Telangana have exclusive jurisdiction.

13. Contact
Questions about these Terms: hello@kaadhale.in or +91 88857 01851.`,

    privacy: `PRIVACY POLICY

Last updated: 16 December 2026

This Privacy Policy explains what personal data Kaadhale collects through this website, why we collect it, and how you can exercise your rights under India's Digital Personal Data Protection Act, 2023 ("DPDP Act").

1. What we collect
• Account data: your name, email address and phone number (optional). Passwords are stored only as a salted bcrypt hash — never in plain text.
• Reservation data: date, time slot, party size, table number, and reservation number.
• Order data: items ordered, order type (delivery, takeaway or dine-in), delivery address, phone number and notes.
• Payment data: payment method and a transaction reference. Card numbers, CVV and UPI credentials are not stored on our servers.
• Reviews: your name, rating and review text.
• Messages: name, email, phone (optional) and message you send through the contact form.
• Usage data: pages and sections visited, and how you arrived (e.g. UTM campaign parameters). This is collected only if you accept analytics cookies. We do not store IP addresses in analytics.

2. Why we use it
To create and secure your account; to confirm your email; to process orders and table reservations; to deliver food and handle refunds; to publish moderated reviews; to answer your messages; to understand which parts of the website are useful; and to meet legal obligations.

3. Legal basis (DPDP Act)
We process your data with your consent (which you can withdraw at any time), for the performance of our service to you (an order or reservation you requested), and for legitimate uses permitted under the DPDP Act.

4. Cookies
This website uses strictly necessary cookies (for example, to keep you signed in) and — only with your consent — an analytics cookie. See our Cookie Policy for details. There are no advertising cookies and no third-party tracking scripts on this website.

5. Sharing
We share data only as needed: with our payment partner to process payments; with our hosting and email providers; with delivery staff to fulfil orders; and with authorities where required by law. We do not sell personal data.

6. How long we keep it
Account data: while your account is active, then 12 months. Order and reservation records: up to 3 years for accounting and dispute purposes. Reviews: while published. Messages: 12 months. Analytics: aggregated after 26 months.

7. Security
We use hashed passwords, encrypted (HTTPS) connections, restricted admin access, rate limiting, input sanitisation and security headers. No system is perfectly secure; if a breach affects you, we will inform you and the Data Protection Board of India as required by the DPDP Act.

8. Your rights
You can ask for a copy of your data, ask us to correct it, ask us to erase it, or withdraw consent by emailing hello@kaadhale.in. You can also delete individual reviews or messages you sent. We respond within 30 days. You may complain to the Data Protection Board of India.

9. Children
This website is not directed at children under 18. We do not knowingly collect data of children.

10. Changes
We will post any change here and update the "Last updated" date.

11. Contact
Kaadhale, 1-1-8, Sarojini Devi Road, opp. Clock Tower, Kummari Guda, Shivaji Nagar, Secunderabad, Telangana 500003 · hello@kaadhale.in · +91 88857 01851`,

    refund: `REFUND & CANCELLATION POLICY

Last updated: 16 December 2026

1. Before your order is accepted
If you cancel an order while its status is still "Placed" (before we accept it), it is cancelled immediately and the full amount is refunded to the original payment method.

2. After your order is accepted
Food is cooked to order, so once the kitchen accepts an order it cannot be cancelled for a refund. If something is wrong with your order — a missing item, a wrong item, or poor quality — tell us on +91 88857 01851 or hello@kaadhale.in with your order number within 30 minutes of delivery or pickup. If we are at fault, we will remake the item, credit it, or refund it in full.

3. Cancellations by us
If we cannot fulfil an order (an item is unavailable, or delivery is not possible), we will tell you promptly and refund the full amount for the affected items. No other compensation is payable.

4. Table reservation fee (₹100)
The reservation fee is adjusted in full against your bill when you dine with us. If you cancel a reservation more than 2 hours before the slot begins, the fee is refunded in full. If you cancel later, or do not arrive within 15 minutes of the slot, the table may be released and the fee is not refunded.

5. Refund timelines
Approved refunds are initiated within 1 working day and generally reach your account within 5–7 working days. The exact time depends on your bank or UPI provider. Refunds always go back to the original payment method.

6. How to request a refund
Email hello@kaadhale.in with your order number (KDO-…) or reservation number (KDR-…) and a short description. We reply within one working day.`,

    cookies: `COOKIE POLICY

Last updated: 16 December 2026

This website keeps cookies to a minimum.

1. Strictly necessary cookies
• kdl_sid — keeps you signed in to your account. It is HttpOnly, protected against cross-site use, and expires after 7 days or when you log out. This cookie is required for the website to work and cannot be switched off.

2. Analytics (only with your consent)
If you accept analytics in the cookie banner, the website records which pages and sections are opened and which campaign link brought you here. No IP addresses, no advertising identifiers and no cross-site tracking are involved, and nothing is recorded before you accept. You can change your choice at any time from the "Cookie settings" link in the footer, which clears your choice so the banner appears again.

3. Local storage
We use your browser's local storage for preferences that never leave your device: dark mode, your cookie choice, your cart, and whether you have already seen the intro. These are not cookies and are not sent to us.

4. Third parties
There are no third-party cookies, fonts, maps or tracking scripts loaded by this website. Everything is served from this site.

5. Questions
Email hello@kaadhale.in.`
  },
  faqs: [
    { q: 'Do you serve only vegetarian food?', a: 'Yes. Kaadhale is a 100% pure vegetarian kitchen. Our menu does not include eggs, meat or fish.' },
    { q: 'What are your opening hours?', a: 'We are open every day from 7:00 AM to 11:00 PM. Breakfast is served 7:00–11:30 AM and dinner from 7:00 PM. The kitchen takes last orders at 10:30 PM.' },
    { q: 'How do table reservations work?', a: 'You can book one of the reservable tables online in 2-hour slots between 7:00 AM and 11:00 PM. A ₹100 fee confirms the booking; it is fully adjusted against your bill. You receive a reservation number and a table number instantly. Tables are held for 15 minutes past your slot.' },
    { q: 'Can I cancel a reservation?', a: 'Yes. Cancel more than 2 hours before your slot for a full refund of the ₹100 fee. You can cancel from Your Account → Reservations.' },
    { q: 'What payment methods do you accept?', a: 'Online we accept cards and UPI. In the restaurant we accept cash, cards, UPI and Google Pay.' },
    { q: 'Do you offer home delivery and takeaway?', a: 'Yes. Add items to your cart, sign in, and choose Delivery, Takeaway or Dine-in at checkout. Delivery orders carry a ₹40 delivery fee.' },
    { q: 'Is there parking?', a: 'Yes — free parking lot and free street parking near the restaurant.' },
    { q: 'Is the restaurant accessible?', a: 'Yes. We offer wheelchair-accessible seating and are happy to help — call us on +91 88857 01851 before you visit.' },
    { q: 'Do you have vegan or millet options?', a: 'Yes. We have a range of millet dosas, millet rice bowls and vegan-friendly dishes. Ask our staff about ghee-free preparations.' },
    { q: 'Can I hold an event or large group booking?', a: 'We have a private dining room and catering. Email hello@kaadhale.in or call us with your date and headcount.' }
  ],
  adminNote: ''
};
