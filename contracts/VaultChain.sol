// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title VaultChain file registry
/// @notice Stores ownership + integrity metadata for client-side-encrypted files.
///         Only the SHA-256 hash of the ENCRYPTED blob and its IPFS CID are recorded; never plaintext.
contract VaultChain {
    struct FileRecord {
        uint256 id;
        address owner;
        string fileName;
        string cid;
        bytes32 contentHash;
        uint256 size;
        uint256 timestamp;
        bool active;
    }

    error EmptyField();
    error UnknownFile();
    error NotOwner();

    event FileRegistered(uint256 indexed id, address indexed owner, string cid, bytes32 contentHash);
    event FileRemoved(uint256 indexed id, address indexed owner);

    FileRecord[] private records;
    mapping(address => uint256[]) private ownerFiles;

    /// @notice Register an encrypted file. msg.sender (wallet-signed) becomes the owner.
    function registerFile(
        string calldata fileName,
        string calldata cid,
        bytes32 contentHash,
        uint256 size
    ) external returns (uint256 id) {
        if (bytes(fileName).length == 0 || bytes(cid).length == 0 || contentHash == bytes32(0)) {
            revert EmptyField();
        }
        id = records.length;
        records.push(FileRecord(id, msg.sender, fileName, cid, contentHash, size, block.timestamp, true));
        ownerFiles[msg.sender].push(id);
        emit FileRegistered(id, msg.sender, cid, contentHash);
    }

    function getFile(uint256 id) public view returns (FileRecord memory) {
        if (id >= records.length) revert UnknownFile();
        return records[id];
    }

    function getFilesByOwner(address owner) external view returns (FileRecord[] memory out) {
        uint256[] storage ids = ownerFiles[owner];
        out = new FileRecord[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            out[i] = records[ids[i]];
        }
    }

    /// @notice True if `hash` equals the hash recorded at registration time.
    function verifyHash(uint256 id, bytes32 hash) external view returns (bool) {
        return getFile(id).contentHash == hash;
    }

    /// @notice Owner-only soft delete (chain history stays immutable; the record is flagged inactive).
    function removeFile(uint256 id) external {
        if (id >= records.length) revert UnknownFile();
        FileRecord storage r = records[id];
        if (r.owner != msg.sender) revert NotOwner();
        r.active = false;
        emit FileRemoved(id, msg.sender);
    }

    function totalFiles() external view returns (uint256) {
        return records.length;
    }
}
