"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

interface PrivacyPolicyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function PrivacyPolicy({
  open,
  onOpenChange,
}: PrivacyPolicyModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>隐私政策</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-sm leading-relaxed">
          <p>
            <strong>生效日期：</strong>2025年1月6日
          </p>
          <p>
            丽水市逐梦科技有限公司（以下简称“我们”）高度重视您的隐私保护。本《隐私政策》说明了当您使用 Chat2Geo 平台（以下简称“本服务”）时，我们如何收集、使用、共享和保护您的个人信息。
          </p>

          <h2 className="font-semibold">1. 我们收集的信息</h2>
          <p>
            <strong>1.1 个人信息</strong>
            <br />
            当您创建账号或使用本服务时，我们可能会收集您主动提供的个人信息，例如您的姓名、电子邮箱地址、所属组织及其他补充信息。
            <br />
            <strong>说明：</strong>我们不会记录或收集您的 IP 地址。
          </p>
          <p>
            <strong>1.2 上传的内容</strong>
            <br />
            为向您提供地理空间分析及相关功能，我们会存储您上传至本服务的内容（例如文本数据、矢量文件或文档），包括您在对话中处理的数据以及您接入本服务的各类文档资料。
          </p>
          <p>
            <strong>1.3 交互数据</strong>
            <br />
            我们可能会收集您在本服务中的基础操作与交互信息（例如功能使用情况、操作时间戳），仅用于优化用户体验及保障平台稳定运行。我们不收集 IP 地址或其他网络标识符。
          </p>

          <h2 className="font-semibold">2. 我们如何使用您的信息</h2>
          <p>
            <strong>2.1 提供本服务</strong>
            <br />
            我们仅将您的信息用于运营和维护本服务，包括执行地理空间分析、生成分析报告并向您展示结果。我们不会向任何第三方出售或为第三方自身目的共享您的数据。
          </p>
          <p>
            <strong>2.2 改进与研发</strong>
            <br />
            我们可能会使用经汇总或匿名化处理的整体功能使用数据进行研究与开发，以持续改进和完善我们的产品与服务。此类数据不会识别到您个人或您的具体用户数据。
          </p>
          <p>
            <strong>2.3 沟通与通知</strong>
            <br />
            我们可能会使用您的联系信息向您发送与本服务直接相关的管理通知、技术公告、更新说明及其他必要信息。
          </p>

          <h2 className="font-semibold">3. 信息共享与披露</h2>
          <p>
            <strong>3.1 向服务提供商的有限披露</strong>
            <br />
            我们可能会与协助我们运营和改进本服务的可信服务提供商共享实现服务所需的最小化信息。此类服务提供商受严格保密义务约束，禁止将相关信息用于向我们提供服务以外的任何用途。
          </p>
          <p>
            <strong>3.2 法律法规要求</strong>
            <br />
            如根据适用法律法规的要求，或响应具有法律效力的司法或行政程序（如法院裁定或传票），我们可能会依法披露您的相关信息。
          </p>
          <p>
            <strong>3.3 业务转让</strong>
            <br />
            如发生合并、收购或资产出售等交易，您的信息可能会作为交易资产的一部分进行转移。若发生此类情况，我们将及时通知您。
          </p>

          <h2 className="font-semibold">4. 数据保留与删除</h2>
          <p>
            <strong>4.1 存储期限</strong>
            <br />
            依据我们的《服务条款》，在您的账号保持有效期间或为向您提供本服务所必需的期限内，我们将保留您的数据。
          </p>
          <p>
            <strong>4.2 删除请求</strong>
            <br />
            您可随时按照本服务内的指引或直接联系我们删除您的数据。数据一经删除，可能无法恢复。
          </p>

          <h2 className="font-semibold">5. 安全措施</h2>
          <p>
            我们采取合理的技术与管理安全措施，防止您的信息遭到未经授权的访问、篡改、披露或毁损。但请注意，任何数据传输或存储方式均无法做到百分之百绝对安全，我们无法对此作出绝对保证。
          </p>

          <h2 className="font-semibold">6. 未成年人隐私保护</h2>
          <p>
            鉴于本服务提供面向专业或学术场景的地理空间分析工具，不面向亦不适用于未满 18 周岁的个人。我们不会有意收集未成年人的个人信息。如果您是家长或监护人并认为我们可能无意中收集了未成年人的信息，请立即联系我们。
          </p>

          <h2 className="font-semibold">7. 本隐私政策的变更</h2>
          <p>
            我们可能会不时更新本《隐私政策》以反映业务实践的变化，并通过更新本页面顶部的“生效日期”通知您。您在政策更新后继续使用本服务，即视为您接受更新后的《隐私政策》。
          </p>
          <p className="text-xs mt-4">最后更新：2025年1月6日</p>
        </div>

        <DialogFooter></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
