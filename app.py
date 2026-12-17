#!/usr/bin/env python3
"""
抖音生活服务 SPI + Webhook 合并服务
包含接口：
- 快点-通知外部商家创单：/api/spi/create_order
- 会员入会：/api/spi/member_join
- 会员退会：/api/spi/member_leave
- 综合预约库存拉取：/api/spi/inventory_pulling
- 综合-创建预约单：/api/spi/create_appointment
- 三方码-预下单：/api/spi/pre_create_order
- 三方码-发券：/api/spi/create_code
- 订座-查询桌台实时库存：/api/spi/booking_stock_query
- KTV-设备启动：/api/spi/open_door
- 餐饮订座-查询是否可订 SPI：/api/spi/booking_check
- 餐饮订座-下预订单 SPI：/api/spi/push_order
- 餐饮订座-取消预订 SPI：/api/spi/booking_cancel
- 三方码退款信息同步SPI:/api/spi/refund_notice
- SPI 接口：综合预约-发起退款:/api/spi/comprehensive_after_sale

- Webhook：/webhook
"""

import hashlib
import json
import os
import time
import uuid
from collections import deque
from datetime import datetime, timedelta
from flask import Flask, request, jsonify, Response

app = Flask(__name__)

# ============ 配置 ============

APP_SECRET = "your_app_secret_here"
ENABLE_SIGN_VERIFY = False
processed_msg_ids = deque(maxlen=1000)
message_logs = deque(maxlen=500)


# ============ 工具函数 ============

def verify_webhook_signature(raw_body, signature):
    if not signature:
        return False
    data = APP_SECRET + raw_body.decode("utf-8")
    expected_sign = hashlib.sha1(data.encode("utf-8")).hexdigest()
    return expected_sign.lower() == signature.lower()


def is_duplicate_msg(msg_id):
    if not msg_id:
        return False
    if msg_id in processed_msg_ids:
        return True
    processed_msg_ids.append(msg_id)
    return False


def log_webhook_message(event, msg_id, content, is_verify=False):
    log_entry = {
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "event": event,
        "msg_id": msg_id,
        "content": content,
        "is_verify": is_verify,
    }
    message_logs.append(log_entry)
    print(f"[Webhook] {log_entry}")


def generate_date_range(start_date_str, end_date_str):
    start_date = datetime.strptime(start_date_str, "%Y-%m-%d")
    end_date = datetime.strptime(end_date_str, "%Y-%m-%d")
    date_list = []
    current = start_date
    while current <= end_date:
        date_list.append(current.strftime("%Y-%m-%d"))
        current += timedelta(days=1)
    return date_list


# ============ SPI 接口：通知外部商家创单 ============

@app.route("/api/spi/create_order", methods=["POST"])
def create_order():
    body = request.get_json(silent=True) or {}
    order_id = body.get("order_id", "")
    order_out_id = "EXT" + uuid.uuid4().hex[:16].upper()
    print(f"[SPI创单] order_id={order_id}, order_out_id={order_out_id}")
    return jsonify({
        "data": {
            "error_code": 0,
            "description": "success",
            "order_id": order_id,
            "order_out_id": order_out_id
        }
    })


# ============ SPI 接口：会员入会 ============

@app.route("/api/spi/member_join", methods=["POST"])
def member_join():
    body = request.get_json(silent=True) or {}
    open_id = body.get("open_id", "")
    account_id = body.get("account_id", "")
    mobile = body.get("mobile", "")
    print(f"[SPI入会] open_id={open_id}, account_id={account_id}, mobile={mobile}")
    return jsonify({
        "data": {
            "error_code": 0,
            "description": "success",
            "is_new_member": False,
            "user_level": 1,
            "point_amount_cent": 0
        }
    })


# ============ SPI 接口：会员退会 ============

@app.route("/api/spi/member_leave", methods=["POST"])
def member_leave():
    body = request.get_json(silent=True) or {}
    open_id = body.get("open_id", "")
    account_id = body.get("account_id", "")
    mobile = body.get("mobile", "")
    print(f"[SPI退会] open_id={open_id}, account_id={account_id}, mobile={mobile}")
    return jsonify({
        "data": {
            "error_code": 0,
            "description": "success"
        }
    })


# ============ SPI 接口：综合预约库存拉取 ============

@app.route("/api/spi/inventory_pulling", methods=["POST"])
def inventory_pulling():
    body = request.get_json(silent=True) or {}
    account_id = body.get("account_id", "")
    poi_id = body.get("poi_id", "")
    sku_info_list = body.get("sku_info_list", [])
    start_date = body.get("start_date", "")
    end_date = body.get("end_date", "")

    if not start_date:
        start_date = datetime.now().strftime("%Y-%m-%d")
    if not end_date:
        end_date = (datetime.now() + timedelta(days=5)).strftime("%Y-%m-%d")

    print(f"[库存拉取] account_id={account_id}, poi_id={poi_id}")
    print(f"  start_date={start_date}, end_date={end_date}")
    print(f"  sku_info_list={json.dumps(sku_info_list, ensure_ascii=False)}")

    date_list = generate_date_range(start_date, end_date)
    sku_real_time_stock_list = []
    for sku_info in sku_info_list:
        sku_id = sku_info.get("sku_id", "")
        real_time_stock_list = []
        for date in date_list:
            real_time_stock_list.append({
                "date": date,
                "available_stock": 10
            })
        sku_real_time_stock_list.append({
            "sku_id": sku_id,
            "sku_out_id": "",
            "real_time_stock_list": real_time_stock_list
        })

    response = {
        "data": {
            "error_code": 0,
            "description": "",
            "account_id": account_id,
            "poi_id": poi_id,
            "sku_real_time_stock_list": sku_real_time_stock_list
        }
    }
    print(f"[库存拉取] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)


# ============ SPI 接口：综合预约-创建预约单 ============

@app.route("/api/spi/create_appointment", methods=["POST"])
def create_appointment():
    body = request.get_json(silent=True) or {}
    book_id = body.get("book_id", "")
    book_info = body.get("book_info", {})
    count = body.get("count", 0)
    poi_id = body.get("poi_id", "")
    product_info = body.get("product_info", [])
    user_infos = body.get("user_infos", [])
    user_notes = body.get("user_notes", "")

    print(f"[创建预约单] book_id={book_id}, poi_id={poi_id}, count={count}")
    print(f"  book_info={json.dumps(book_info, ensure_ascii=False)}")
    print(f"  product_info={json.dumps(product_info, ensure_ascii=False)}")
    print(f"  user_infos={json.dumps(user_infos, ensure_ascii=False)}")
    print(f"  user_notes={user_notes}")

    out_book_id = "BOOK" + uuid.uuid4().hex[:16].upper()

    response = {
        "data": {
            "error_code": 0,
            "description": "",
            "book_id": book_id,
            "out_book_id": out_book_id,
            "confirm_info": {
                "confirm_mode": 1,
                "confirm_result": 1,
                "fulfil_type": 1,
                "hotel_confirm_number": "",
                "room_name":"大包"
            }
        }
    }
    print(f"[创建预约单] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)


# ============ SPI 接口：预下单 ============

@app.route("/api/spi/pre_create_order", methods=["POST"])
def pre_create_order():
    body = request.get_json(silent=True) or {}
    order_id = body.get("order_id", "")
    sku_id = body.get("sku_id", "")
    third_product_id = body.get("third_product_id", "")
    count = body.get("count", 0)
    third_sku_id = body.get("third_sku_id", "")
    order_type = body.get("order_type", 0)
    original_amount = body.get("original_amount", 0)
    create_order_time = body.get("create_order_time", 0)

    print(f"[预下单] order_id={order_id}, sku_id={sku_id}, count={count}")
    print(f"  third_product_id={third_product_id}, third_sku_id={third_sku_id}")
    print(f"  order_type={order_type}, original_amount={original_amount}")
    print(f"  create_order_time={create_order_time}")

    ext_order_id = "EXT" + uuid.uuid4().hex[:16].upper()

    response = {
        "data": {
            "error_code": 0,
            "description": "success",
            "ext_order_id": ext_order_id
        }
    }
    print(f"[预下单] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)


# ============ SPI 接口：发券 ============

@app.route("/api/spi/create_code", methods=["POST"])
def create_code():
    body = request.get_json(silent=True) or {}
    order_id = body.get("order_id", "")
    third_order_id = body.get("third_order_id", "")
    count = body.get("count", 0)
    start_time = body.get("start_time", 0)
    expire_time = body.get("expire_time", 0)
    sku = body.get("sku", {})
    open_id = body.get("open_id", "")

    sku_id = sku.get("sku_id", "") if isinstance(sku, dict) else ""
    sku_name = sku.get("sku_name", "") if isinstance(sku, dict) else ""
    third_sku_id = sku.get("third_sku_id", "") if isinstance(sku, dict) else ""

    print(f"[发券] order_id={order_id}, third_order_id={third_order_id}, count={count}")
    print(f"  sku_id={sku_id}, sku_name={sku_name}, third_sku_id={third_sku_id}")
    print(f"  open_id={open_id}, start_time={start_time}, expire_time={expire_time}")

    # 随机生成券码，数量等于 count
    codes = []
    for i in range(max(count, 1)):
        code = "CODE" + uuid.uuid4().hex[:12].upper()
        codes.append(code)

    response = {
        "data": {
            "error_code": 0,
            "description": "success",
            "result": 1,
            "codes": codes
        }
    }
    print(f"[发券] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)


# ============ SPI 接口：查询桌台实时库存 ============

@app.route("/api/spi/booking_stock_query", methods=["POST"])
def booking_stock_query():
    body = request.get_json(silent=True) or {}
    poi_id = body.get("poi_id", "")
    start_time = body.get("start_time", 0)
    end_time = body.get("end_time", 0)

    print(f"[桌台库存查询] poi_id={poi_id}, start_time={start_time}, end_time={end_time}")

    response = {
        "data": {
            "error_code": 0,
            "description": "success",
            "values": [
                {
                    "start_time": "00:00",
                    "end_time": "23:00",
                    "tables": [
                        {
                            "type_id": "1083",
                            "location_type": 0,
                            "start_time": "00:00",
                            "end_time": "23:00",
                            "min_people": 1,
                            "max_people": 4,
                            "people_num": 4,
                            "used_quantity": 0,
                            "reserve_quantity": 10
                        }
                    ]
                }
            ]
        }
    }
    print(f"[桌台库存查询] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)


# ============ SPI 接口：设备启动通知 ============

@app.route("/api/spi/open_door", methods=["POST"])
def open_door():
    body = request.get_json(silent=True) or {}
    order_id = body.get("order_id", "")
    out_book_id = body.get("out_book_id", "")
    print(f"[设备启动] order_id={order_id}, out_book_id={out_book_id}")
    response = {
        "data": {
            "error_code": 0,
            "description": "success"
        }
    }
    print(f"[设备启动] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)


# ============ 餐饮订座：SPI 接口：查询是否可订 ============

@app.route("/api/spi/booking_check", methods=["POST"])
def booking_check():
    """
    查询是否可订 SPI
    抖音用户下预定单时，调服务商校验是否可订
    result: 1=允许下单, 2=不可下单
    error_code 固定返回 0
    """
    body = request.get_json(silent=True) or {}

    request_id = body.get("request_id", "")
    poi_id = body.get("poi_id", "")
    participant_number = body.get("participant_number", 0)
    dinning_time = body.get("dinning_time", "")
    location_type = body.get("location_type", "")
    contact_phone = body.get("contact_phone", "")

    print(f"[查询是否可订] request_id={request_id}, poi_id={poi_id}")
    print(f"  participant_number={participant_number}, dinning_time={dinning_time}")
    print(f"  location_type={location_type}, contact_phone={contact_phone}")

    response = {
        "data": {
            "error_code": 0,
            "description": "success",
            "result": 1,          # 1 允许下单
            "fail_code": 0,
            "other_fail_msg": ""
        }
    }
    print(f"[查询是否可订] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)

# ============ 餐饮订座-SPI 接口：下预订单（同步接单） ============

@app.route("/api/spi/push_order", methods=["POST"])
def push_order():
    """
    下预订单 SPI（同步接单）
    餐饮订座订单支付完成后，抖音推单给商户
    Action: booking.catering.push_order
    同步接单 = 直接返回 receipt_status=1（已接单）
    """
    body = request.get_json(silent=True) or {}

    dinning_time = body.get("dinning_time", "")
    location_type = body.get("location_type", "")
    order_id = body.get("order_id", "")
    participant_number = body.get("participant_number", 0)
    poi_id = body.get("poi_id", "")
    request_id = body.get("request_id", "")
    amount = body.get("amount", {})
    contact_name = body.get("contact_name", "")
    contact_phone = body.get("contact_phone", "")
    custmemo = body.get("custmemo", "")
    sex = body.get("sex", "")
    create_order_time = body.get("create_order_time", 0)
    pay_time = body.get("pay_time", 0)
    update_order_time = body.get("update_order_time", 0)

    print(f"[同步接单] order_id={order_id}, poi_id={poi_id}, request_id={request_id}")
    print(f"  dinning_time={dinning_time}, location_type={location_type}")
    print(f"  participant_number={participant_number}")
    print(f"  amount={json.dumps(amount, ensure_ascii=False)}")
    print(f"  contact_name={contact_name}, contact_phone={contact_phone}")
    print(f"  custmemo={custmemo}, sex={sex}")
    print(f"  create_order_time={create_order_time}, pay_time={pay_time}, update_order_time={update_order_time}")

    ext_order_id = "EXT" + uuid.uuid4().hex[:16].upper()

    response = {
        "data": {
            "error_code": 0,
            "description": "success",
            "ext_order_id": ext_order_id,
            "receipt_status": 1,   # 1 已接单（同步接单）
            "refuse_reason": "",
            "refuse_reason_code": 0
        }
    }
    print(f"[同步接单] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)

# ============ SPI 接口：取消预订 ============

@app.route("/api/spi/booking_cancel", methods=["POST"])
def booking_cancel():
    """
    取消预订 SPI
    用户在抖音APP取消订座后，抖音调商家接口取消预定
    error_code 固定返回 0
    """
    body = request.get_json(silent=True) or {}

    request_id = body.get("request_id", "")
    order_id = body.get("order_id", "")
    ext_order_id = body.get("ext_order_id", "")
    cancel_time = body.get("cancel_time", 0)
    cancel_reason = body.get("cancel_reason", "")

    print(f"[取消预订] request_id={request_id}, order_id={order_id}")
    print(f"  ext_order_id={ext_order_id}, cancel_time={cancel_time}")
    print(f"  cancel_reason={cancel_reason}")

    response = {
        "data": {
            "error_code": 0,
            "description": "success"
        }
    }
    print(f"[取消预订] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)

# ============ 三方码-SPI 接口：退款信息同步 ============

@app.route("/api/spi/refund_notice", methods=["POST"])
def refund_notice():
    """
    退款信息同步 SPI
    抖音侧同步退款状态给商家（超时自动退/客服退/来客审核等）
    error_code 固定返回 0
    """
    body = request.get_json(silent=True) or {}

    order_id = body.get("order_id", "")
    after_sale_id = body.get("after_sale_id", "")
    after_sale_type = body.get("after_sale_type", 0)
    notice_list = body.get("notice_list", [])

    print(f"[退款信息同步] order_id={order_id}, after_sale_id={after_sale_id}")
    print(f"  after_sale_type={after_sale_type}, notice_list={json.dumps(notice_list, ensure_ascii=False)}")

    response = {
        "data": {
            "error_code": 0,
            "description": "success"
        }
    }
    print(f"[退款信息同步] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)

# ============ Webhook 接口 ============

@app.route("/webhook", methods=["POST"])
def webhook():
    raw_body = request.get_data()
    msg_id = request.headers.get("Msg-Id", "")
    signature = request.headers.get("X-Douyin-Signature", "")

    try:
        body = json.loads(raw_body.decode("utf-8"))
    except Exception as e:
        print(f"[Webhook] JSON解析失败: {e}")
        return Response(status=200)

    event = body.get("event", "")
    content = body.get("content", "")

    # challenge 验证
    if event == "verify_webhook":
        challenge = None
        if isinstance(content, dict):
            challenge = content.get("challenge")
        elif isinstance(content, str):
            try:
                challenge = json.loads(content).get("challenge")
            except Exception:
                pass
        log_webhook_message(event, msg_id, content, is_verify=True)
        if challenge is not None:
            return jsonify({"challenge": challenge})
        return Response(status=200)

    # 签名验证
    if ENABLE_SIGN_VERIFY and not verify_webhook_signature(raw_body, signature):
        print(f"[Webhook] 签名验证失败, msg_id={msg_id}")
        return Response(status=200)

    # 消息去重
    if is_duplicate_msg(msg_id):
        print(f"[Webhook] 重复消息, msg_id={msg_id}")
        return Response(status=200)

    # 解析 content
    parsed_content = {}
    if isinstance(content, str):
        try:
            parsed_content = json.loads(content)
        except Exception as e:
            print(f"[Webhook] content解析失败: {e}")
    elif isinstance(content, dict):
        parsed_content = content

    log_webhook_message(event, msg_id, parsed_content)
    action = parsed_content.get("action", "") if isinstance(parsed_content, dict) else ""
    print(f"[Webhook] 收到消息, event={event}, action={action}")

    return Response(status=200)


# ============ SPI 接口：综合预约-发起退款 ============

@app.route("/api/spi/comprehensive_after_sale", methods=["POST"])
def comprehensive_after_sale():
    """
    发起退款 SPI
    抖音侧调用第三方发起退款，需保证幂等
    Action: life.comprehensive_reserve.after.sale
    audit_result: 0=待确认 1=允许退款 2=拒绝退款
    error_code 固定返回 0
    """
    body = request.get_json(silent=True) or {}

    after_sale_id = body.get("after_sale_id", "")
    after_sale_type = body.get("after_sale_type", 0)
    apply_source = body.get("apply_source", 0)
    order_id = body.get("order_id", "")
    refund_time = body.get("refund_time", 0)
    total_refund_amount = body.get("total_refund_amount", 0)
    user_refund_amount = body.get("user_refund_amount", 0)
    refund_reason = body.get("refund_reason", {})

    print(f"[发起退款] after_sale_id={after_sale_id}, order_id={order_id}")
    print(f"  after_sale_type={after_sale_type}, apply_source={apply_source}")
    print(f"  refund_time={refund_time}")
    print(f"  total_refund_amount={total_refund_amount}, user_refund_amount={user_refund_amount}")
    print(f"  refund_reason={json.dumps(refund_reason, ensure_ascii=False)}")

    response = {
        "data": {
            "error_code": 0,
            "description": "success",
            "after_sale_id": after_sale_id,
            "order_id": order_id,
            "audit_result": 0,      # 0 待确认
            "result_reason": ""
        }
    }
    print(f"[发起退款] 返回: {json.dumps(response, ensure_ascii=False)}")
    return jsonify(response)



# ============ 管理接口 ============

@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "service": "douyin-spi-all"})


@app.route("/logs", methods=["GET"])
def logs():
    return jsonify({
        "total": len(message_logs),
        "logs": list(message_logs)[::-1]
    })


@app.route("/config", methods=["GET", "POST"])
def config():
    global APP_SECRET, ENABLE_SIGN_VERIFY
    if request.method == "GET":
        return jsonify({
            "app_secret": APP_SECRET[:4] + "****" if APP_SECRET else "",
            "enable_sign_verify": ENABLE_SIGN_VERIFY,
        })
    else:
        data = request.get_json(silent=True) or {}
        if "app_secret" in data:
            APP_SECRET = data["app_secret"]
        if "enable_sign_verify" in data:
            ENABLE_SIGN_VERIFY = data["enable_sign_verify"]
        return jsonify({"status": "ok", "message": "配置已更新"})


@app.route("/", methods=["GET"])
def index():
    return jsonify({
        "message": "抖音SPI+Webhook合并服务运行中",
        "endpoints": {
           "spi_create_order": "POST /api/spi/create_order",
            "spi_member_join": "POST /api/spi/member_join",
            "spi_member_leave": "POST /api/spi/member_leave",
            "spi_inventory_pulling": "POST /api/spi/inventory_pulling",
            "spi_create_appointment": "POST /api/spi/create_appointment",
            "spi_pre_create_order": "POST /api/spi/pre_create_order",
            "spi_create_code": "POST /api/spi/create_code",
            "spi_booking_stock_query": "POST /api/spi/booking_stock_query",
            "spi_open_door": "POST /api/spi/open_door",
            "spi_booking_check": "POST /api/spi/booking_check",
            "spi_push_order": "POST /api/spi/push_order",
            "spi_booking_cancel": "POST /api/spi/booking_cancel",
            "spi_refund_notice": "POST /api/spi/refund_notice",
            "life.comprehensive_reserve.after.sale": "POST /api/spi/comprehensive_after_sale",
            "webhook": "POST /webhook",
            "health": "GET /health",
            "logs": "GET /logs",
            "config": "GET/POST /config"
        }
    })


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    app.run(host="0.0.0.0", port=port, debug=False)
