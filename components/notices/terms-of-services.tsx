"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

interface TermsOfServiceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function TermsOfService({
  open,
  onOpenChange,
}: TermsOfServiceModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>服务条款</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-sm leading-relaxed">
          <p>
            <strong>生效日期：</strong>2025年1月6日
          </p>
          <p>
            欢迎使用由丽水市逐梦科技有限公司（以下简称“我们”）提供的 Chat2Geo 平台（以下简称“本服务”）。访问或使用本服务，即表示您同意受本《服务条款》（以下简称“本条款”）的约束。如您不同意本条款的任何内容，请勿使用本服务。
          </p>

          <h2 className="font-semibold">1. 服务访问</h2>
          <p>
            <strong>1.1 账号权限范围</strong>
            <br />
            您对本服务的访问受您当前有效方案及工作区权限的约束。账号凭证仅供个人用户本人使用，不得转让或出借。
          </p>
          <p>
            <strong>1.2 平台演进</strong>
            <br />
            我们将持续优化地理空间模型、数据集与分析工具。为保障分析精度与服务可靠性，特定功能或第三方数据源可能会随时间调整或更新。
          </p>
          <p>
            <strong>1.3 用户反馈</strong>
            <br />
            我们欢迎您就本服务的使用体验提出建议与反馈。您授予我们非排他、永久、不可撤销且免版税的许可，允许我们在产品与服务中使用、修改并采纳您提供的任何反馈。
          </p>

          <h2 className="font-semibold">2. 用户账号</h2>
          <p>
            <strong>2.1 账号注册</strong>
            <br />
            使用本服务的特定功能可能需要您创建账号。您同意在注册过程中提供真实、准确、最新且完整的信息，并在信息变更时及时更新以保持其准确性与完整性。
          </p>
          <p>
            <strong>2.2 账号安全</strong>
            <br />
            您须妥善保管账号登录凭证，并对您账号下发生的一切活动承担责任。如发现任何未经授权使用您账号或其他安全漏洞的情况，您须立即通知我们。
          </p>

          <h2 className="font-semibold">3. 用户内容与数据</h2>
          <p>
            <strong>3.1 数据存储</strong>
            <br />
            您上传至本服务的对话记录、分析结果及文档资料（统称“用户数据”）将存储在我们的系统中，以便您后续查阅或重新加载。
          </p>
          <p>
            <strong>3.2 用户数据所有权</strong>
            <br />
            您保留对所上传内容的全部所有权。您向本服务上传内容，即授予我们有限的、非排他的权利，仅用于向您提供本服务之目的对您的内容进行存储、复制与处理。
          </p>
          <p>
            <strong>3.3 专属用途</strong>
            <br />
            您的会话历史及上传的任何文档仅用于为您自身开展并增强地理空间分析服务。我们不会将您的内容共享或用于任何其他目的。
          </p>

          <h2 className="font-semibold">4. 许可与使用规范</h2>
          <p>
            <strong>4.1 许可授予</strong>
            <br />
            在遵守本条款的前提下，我们授予您有限的、不可转让、非排他、可撤销的许可，仅限出于合法目的使用本服务。
          </p>
          <p>
            <strong>4.2 禁止行为</strong>
            <br />
            您同意不利用本服务从事以下行为：
          </p>
          <ul className="list-disc list-inside ml-4">
            <li>违反任何地方、国家或国际法律法规。</li>
            <li>侵犯或盗用任何第三方的知识产权。</li>
            <li>上传恶意软件、病毒或其他有害、破坏性内容。</li>
            <li>执行您未获得授权的分析或系统操作。</li>
          </ul>

          <h2 className="font-semibold">5. 知识产权</h2>
          <p>
            本服务相关的全部知识产权（包括商标、徽标、界面设计及底层技术等）均归我们所有或由我们合法获得授权。除本条款明确约定外，本条款不向您授予任何关于我们知识产权的权利、所有权或权益。
          </p>

          <h2 className="font-semibold">6. 免责声明</h2>
          <p>
            <strong>6.1 服务可用性</strong>
            <br />
            本服务按“现状”和“可用”基础提供。卫星遥感影像、第三方 API 及分析结果受数据源可用性及固有测量不确定性的影响。
          </p>
          <p>
            <strong>6.2 无担保声明</strong>
            <br />
            我们不作任何明示或默示的担保，包括但不限于适销性、特定用途适用性及不侵权的默示担保。
          </p>

          <h2 className="font-semibold">7. 责任限制</h2>
          <p>
            在法律允许的最大范围内，对于因使用或无法使用本服务而产生或与之相关的任何间接、附带、特殊、后果性或惩罚性损害，即使我们已被告知可能发生此类损害，我们亦不承担责任。
          </p>

          <h2 className="font-semibold">8. 服务终止与数据清除</h2>
          <p>
            <strong>8.1 终止</strong>
            <br />
            我们保留随时因任何原因在不提前通知且不承担责任的情况下终止或暂停您访问本服务的权利。您亦可随时停止使用本服务。
          </p>
          <p>
            <strong>8.2 数据清除</strong>
            <br />
            在账号注销或提交删除请求后，您存储的项目、对话及上传的数据集将被永久清除，且该操作不可逆转。
          </p>

          <h2 className="font-semibold">9. 适用法律与争议解决</h2>
          <p>
            本条款受丽水市逐梦科技有限公司注册地所在司法管辖区的法律管辖并据其解释，不适用冲突法规则。因本条款引起的任何争议均应提交至该司法管辖区有管辖权的法院专属解决。
          </p>

          <h2 className="font-semibold">10. 条款变更</h2>
          <p>
            我们保留随时修改本条款的权利。如发生重大变更，我们将通过更新本页面顶部的“生效日期”向您通知。您在变更生效后继续使用本服务，即视为您接受修改后的条款。
          </p>

          <p className="text-xs mt-4">最后更新：2025年1月6日</p>
        </div>

        <DialogFooter></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
