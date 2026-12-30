# PizzaHub Server

Express + MongoDB API for PizzaHub, a pizza ordering and delivery platform.

- **Live API:** _add your link after deploying_
- **Server repository:** https://github.com/humayra-yeasmin-star8/FunPizza_Server
- **Client repository:** https://github.com/humayra-yeasmin-star8/FunPizza_Client

Built with `express`, `mongodb`, `jose` (checks JWTs), `stripe`, `cors` and
`dotenv`, in TypeScript.

## Run locally

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in
3. `npm run dev`

## Environment variables

| Name          | Purpose                                         |
| ------------- | ----------------------------------------------- |
| `PORT`        | Port to run on (default 5000)                   |
| `MONGODB_URI` | MongoDB connection string                       |
| `DB_NAME`     | Database name (default `pizzahubdb`)            |
| `CLIENT_URL`  | Client address, for CORS and token verification |
| `STRIPE_SECRET_KEY` | Stripe secret key (`sk_test_...` locally) |
| `STRIPE_PRICE_ID` | The monthly Premium price (`price_...`) |
| `STRIPE_WEBHOOK_SECRET` | Checks that webhooks come from Stripe (`whsec_...`) |
| `IMGBB_API_KEY` | Optional. Uploads menu photos to ImgBB |

## How requests are protected

`verifyToken` checks the JWT against the client's public keys
(`CLIENT_URL/api/auth/jwks`), then loads the user from MongoDB. `requireRole`
checks the role stored there. No or bad token returns 401; a blocked user or the
wrong role returns 403.

## Routes

| Route         | Access    | Returns           |
| ------------- | --------- | ----------------- |
| `GET /`       | Public    | Health message    |
| `GET /api/me` | Signed in | The current user  |
| `GET /api/menu` | Public  | Menu items and the locations they're sold in |
| `GET /api/menu/:id` | Public | One menu item, with its ingredients and vendor |

`GET /api/menu` takes these optional filters:

| Query                  | Values                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `search`               | Words from the name, description or ingredients                                             |
| `category`             | `classic`, `vegetarian`, `meat-lovers`, `specialty`, `sides`, `beverages`, `best-sellers` |
| `location`             | A location name, such as `Gulshan`                                                          |
| `minPrice`, `maxPrice` | Prices in dollars                                                                           |
| `sort`                 | `price-asc`, `price-desc`                                                                   |

They can be combined. Invalid values are ignored. Only approved items are
returned. Premium vendors' items are marked
`featured` and come first, unless the list is sorted by price.

### Order routes

These need a signed-in user. Lists take `page` and `status` (`pending`,
`accepted`, `rejected` or `cancelled`).

| Route                      | Purpose                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `GET /api/orders`          | Orders you placed                                                                            |
| `GET /api/orders/overview` | How many orders you placed: total, pending, accepted, rejected and cancelled, and per day                          |
| `GET /api/orders/:id`      | One order you placed                                                                         |
| `GET /api/orders/received` | Orders customers placed with you (vendors only)                                              |
| `POST /api/orders`         | Place an order (`itemId`, `deliveryDate`, `deliveryAddress`, optional `message`)         |
| `PATCH /api/orders/:id`    | Answer a pending order (`status`): vendors accept or reject it, customers cancel it          |

You can't order your own item, or the same item twice for one date while the
first order is pending or accepted. The server creates a unique index on
`orders` when it starts, which enforces that second rule.

### Vendor routes

These need a vendor's token, and only ever touch that vendor's own things.

| Route                         | Purpose                                                        |
| ----------------------------- | -------------------------------------------------------------- |
| `GET /api/vendor/overview`    | Dashboard totals, plan and chart data                          |
| `GET /api/vendor/menu`        | Your items (`page`, `search`, `status`)                        |
| `GET /api/vendor/menu/:id`    | One of your items                                              |
| `POST /api/vendor/photos`     | Upload one photo (JPG, PNG or WebP, up to 4 MB); returns its `url` |
| `POST /api/vendor/menu`       | Add an item. It's pending until an admin approves it           |
| `PUT /api/vendor/menu/:id`    | Change an item's details, which sends it back for approval     |
| `PATCH /api/vendor/menu/:id`  | Switch an approved item on or off (`isActive`)                 |
| `DELETE /api/vendor/menu/:id` | Delete an item                                                 |

### Premium subscription routes

For vendors only. The vendor always comes from the token.

| Route                             | Purpose                                                    |
| --------------------------------- | ---------------------------------------------------------- |
| `GET /api/subscription`           | Your plan, active items and last payment                   |
| `POST /api/subscription/checkout` | Start an upgrade; returns the Stripe Checkout `url`        |
| `PATCH /api/subscription`         | Stop renewing (`cancel: true`) or keep it (`cancel: false`) |

Vendors can have 3 active menu items, or any number with Premium. If Premium
ends, the oldest 3 stay active and the rest are paused until it's back. Items
approved while a vendor has no room are paused the same way.

`POST /api/stripe/webhook` is for Stripe only. It checks Stripe's signature, and
is the only thing that turns Premium on or saves a transaction. To receive
webhooks locally, keep this running:

```bash
stripe listen --events checkout.session.completed,invoice.paid,invoice.payment_failed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted --forward-to localhost:5000/api/stripe/webhook
```

### Admin routes

These need an admin's token. Lists take `page`, plus the filters shown.

| Route                              | Purpose                                                  |
| ---------------------------------- | -------------------------------------------------------- |
| `GET /api/admin/overview`          | Dashboard totals and chart data                          |
| `GET /api/admin/users`             | List users (`search`, `role`)                            |
| `GET /api/admin/users/:id`         | One user's details                                       |
| `PATCH /api/admin/users/:id`       | Block or unblock (`isBlocked`)                           |
| `GET /api/admin/menu`              | List menu items (`search`, `status`, `category`)         |
| `PATCH /api/admin/menu/:id`        | Approve or reject (`status`), switch on/off (`isActive`) |
| `DELETE /api/admin/menu/:id`       | Delete a menu item                                       |
| `GET /api/admin/transactions`      | List payments (`status`). Read-only                      |
