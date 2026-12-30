# PizzaHub Server

Express + MongoDB API for PizzaHub, a pizza ordering and delivery platform.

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

| Query      | Values                                      |
| ---------- | ------------------------------------------- |
| `category` | `pizzas`, `drinks`, `sides`, `best-sellers` |
| `location` | A location name, such as `Gulshan`          |
| `sort`     | `price-asc`, `price-desc`                   |

Only approved and active items are returned.

### Order routes

These need a signed-in user. Lists take `page` and `status` (`pending`,
`accepted`, `rejected` or `cancelled`).

| Route                      | Purpose                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `GET /api/orders`          | Orders you placed                                                                            |
| `GET /api/orders/received` | Orders customers placed with you (vendors only)                                              |
| `POST /api/orders`         | Place an order (`menuItemId`, `deliveryDate`, `deliveryAddress`, optional `message`)         |
| `PATCH /api/orders/:id`    | Answer a pending order (`status`): vendors accept or reject it, customers cancel it          |

You can't order your own item, or the same item twice for one date while the
first order is pending or accepted. The server creates a unique index on
`orders` when it starts, which enforces that second rule.

### Admin routes

These need an admin's token. Lists take `page`, plus the filters shown.

| Route                              | Purpose                                                  |
| ---------------------------------- | -------------------------------------------------------- |
| `GET /api/admin/overview`          | Dashboard totals                                         |
| `GET /api/admin/users`             | List users (`search`, `role`)                            |
| `GET /api/admin/users/:id`         | One user's details                                       |
| `PATCH /api/admin/users/:id`       | Block or unblock (`isBlocked`)                           |
| `GET /api/admin/menu`              | List menu items (`search`, `status`, `category`)         |
| `PATCH /api/admin/menu/:id`        | Approve or reject (`status`), switch on/off (`isActive`) |
| `DELETE /api/admin/menu/:id`       | Delete a menu item                                       |
| `GET /api/admin/transactions`      | List payments (`status`). Read-only                      |
