<script lang="ts">
	import dayjs from "dayjs";

	import { navigate } from "svelte-routing";
	import Main from "../components/templates/Main.svelte";
	import request from "../lib/request";

	const getUploadErrorMessage = (error: any): string => {
		const data = error && error.response ? error.response.data : null;
		if (typeof data === "string" && data.trim()) return data.trim().slice(0, 1200);

		// ASP.NET [ApiController] validation errors are usually returned as an
		// object keyed by field name, not as an array.
		if (data && data.errors && typeof data.errors === "object") {
			const messages: string[] = [];
			for (const [field, value] of Object.entries(data.errors)) {
				const fieldMessages = Array.isArray(value) ? value : [value];
				for (const message of fieldMessages) {
					if (message) messages.push(field + ": " + String(message));
				}
			}
			if (messages.length) return messages.join(" | ").slice(0, 1200);
		}
		if (data && Array.isArray(data.errors) && data.errors.length) {
			const messages = data.errors.map((entry: any) =>
				String(entry && (entry.message || entry.title || entry.code) || entry)
			);
			if (messages.length) return messages.join(" | ").slice(0, 1200);
		}
		if (data && (data.message || data.title || data.error)) {
			return String(data.message || data.title || data.error);
		}
		return error && error.message ? String(error.message) : "Item creation failed. Please try again.";
	};
	let disabled = false;
	let errorMessage: string | undefined;
	import * as rank from "../stores/rank";
	rank.promise.then(() => {
		if (!rank.is("admin")) {
			errorMessage = "You must have the administrator permission to do this.";
		}
	});
	let assetTypeId = "";
	$: isImageAsset = ["1", "2", "13", "18"].includes(assetTypeId);
</script>

<svelte:head>
	<title>Create Item</title>
</svelte:head>

<Main>
	<div class="row">
		<div class="col-12">
			<h1>Create Item</h1>
			{#if errorMessage}
				<p class="err">{errorMessage}</p>
			{/if}
		</div>
		<div class="col-6">
			<label for="name">Name</label>
			<input type="text" class="form-control" id="name" {disabled} />
		</div>
		<div class="col-6">
			<label for="description">Description (Optional)</label>
			<input type="text" class="form-control" id="description" />
		</div>
		<div class="col-6">
			<label for="assettype">Type</label>
			<select class="form-control" id="assettype" bind:value={assetTypeId}>
				<option value="" disabled>Select an asset type</option>
				{#await request.get("/asset/types") then data}
					{#each Object.getOwnPropertyNames(data.data) as element}
						{#if !isNaN(parseInt(element))}
							<option value={element}>{data.data[element]}</option>
						{/if}
					{/each}
				{/await}
			</select>
		</div>
		<div class="col-6">
			<label for="assetgenre">Genre</label>
			<select class="form-control" id="assetgenre">
				{#await request.get("/asset/genres") then data}
					{#each Object.getOwnPropertyNames(data.data) as element}
						{#if !isNaN(parseInt(element))}
							<option value={element}>{data.data[element]}</option>
						{/if}
					{/each}
				{/await}
			</select>
		</div>
		{#if assetTypeId === "32"}
			<div class="col-12 mt-4 mb-4">
				<label for="rbxm">CSV of Package Asset IDs (e.g. "1,2,3")</label>
				<input type="text" class="form-control" id="assetIdsForPackage" />
			</div>
		{:else}
			<div class="col-12 mt-4 mb-4">
				<label for="rbxm">{isImageAsset ? "PNG or JPG image file" : ".RBXM File"}</label>
				<input
					type="file"
					class="form-control"
					id="rbxm"
					accept={isImageAsset ? "image/png,image/jpeg,.png,.jpg,.jpeg" : ".rbxm,.rbxmx"}
				/>
			</div>
		{/if}
		<div class="col-12">
			<h3>Economy</h3>
			<div class="row">
				<div class="col-4">
					<label for="name">Price (Optional)</label>
					<input type="text" class="form-control" id="price" {disabled} />
				</div>
				<div class="col-2 mt-4">
					<label for="is_for_sale">For Sale: </label>
					<input type="checkbox" class="form-check-input" id="is_for_sale" />
				</div>
				<div class="col-6">
					<label for="description">Limited Status</label>
					<select class="form-control" id="limited-status">
						<option value="false">Not Limited</option>
						<option value="limited">Limited</option>
						<option value="limited_u">Limited Unique</option>
					</select>
				</div>
				<div class="col-6">
					<label for="description">Max Copy Count (optional)</label>
					<input type="text" class="form-control" id="max-copies" />
				</div>
				<div class="col-6">
					<label for="description">Offsale Time (EST) (optional)</label>
					<input type="text" class="form-control" id="offsale-time" placeholder="Format: YYYY-MM-DD HH:MM:SS" />
				</div>
			</div>
		</div>
		<div class="col-12 mt-4">
			<button
				class="btn btn-success"
				{disabled}
				on:click={(e) => {
					e.preventDefault();
					if (disabled) {
						return;
					}
					const name = document.getElementById("name").value.trim();
					if (!name) {
						errorMessage = "Enter a name for the item.";
						return;
					}
					if (!assetTypeId) {
						errorMessage = "Select an asset type.";
						return;
					}
					const isPackage = assetTypeId === "32";
					const uploadInput = document.getElementById("rbxm");
					const uploadFile = uploadInput && uploadInput.files && uploadInput.files[0];
					const packageAssetIdsInput = document.getElementById("assetIdsForPackage");
					if (!isPackage && !uploadFile) {
						errorMessage = isImageAsset
							? "Choose a PNG or JPG image to upload."
							: "Choose an .RBXM file to upload.";
						return;
					}
					if (isPackage && !packageAssetIdsInput.value.trim()) {
						errorMessage = "Enter the asset IDs for the package.";
						return;
					}
					let bodyFormData = new FormData();
					bodyFormData.append("name", name);
					bodyFormData.append("description", document.getElementById("description").value);
					bodyFormData.append("assetTypeId", assetTypeId);
					bodyFormData.append("genre", document.getElementById("assetgenre").value);
					// Send all boolean fields explicitly so multipart model binding
					// does not depend on missing-checkbox defaults.
					bodyFormData.append("isForSale", document.getElementById("is_for_sale").checked ? "true" : "false");
					const price = document.getElementById("price").value.trim();
					if (price !== "") bodyFormData.append("price", price);
					let offsaleTime = document.getElementById("offsale-time").value;
					if (offsaleTime) {
						const v = dayjs(offsaleTime, "YYYY-MM-DD HH:MM:SS");
						if (!v.isValid()) {
							errorMessage = `The offsale time specified is not valid. The format is "YYYY-MM-DD HH:MM:SS"`;
							return;
						}
						bodyFormData.append("offsaleDeadline", v.format());
					}
					let limStatus = document.getElementById("limited-status").value;
					if (limStatus === "limited" || limStatus === "limited_u") {
						bodyFormData.append("isLimited", "true");
					}
					if (limStatus === "limited_u") {
						bodyFormData.append("isLimitedUnique", "true");
					}
					let maxCopies = document.getElementById("max-copies").value;
					if (maxCopies !== "") {
						bodyFormData.append("maxCopies", maxCopies);
					}
					if (uploadFile) {
						bodyFormData.append("rbxm", uploadFile);
					}
					if (isPackage) {
						bodyFormData.append("packageAssetIds", packageAssetIdsInput.value.trim());
					}
					disabled = true;
					request
						.post("/asset/create", bodyFormData)
						.then((d) => {
							window.location.href = `/catalog/${d.data.assetId}/--`;
						})
						.catch((e) => {
							errorMessage = getUploadErrorMessage(e);
						})
						.finally(() => {
							disabled = false;
						});
				}}>Create Asset</button
			>
		</div>
	</div>
</Main>

<style>
	p.err {
		color: red;
	}
</style>
